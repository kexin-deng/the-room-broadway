from __future__ import annotations

import json
import math
import re
from collections import defaultdict
from pathlib import Path
from statistics import median

import pandas as pd
import pdfplumber


ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = ROOT / "data" / "seating_manifest.json"
REFERENCE_PATH = ROOT / "data" / "theatre_capacity_reference.csv"
GROSSES_PATH = ROOT / "data" / "raw" / "grosses.csv"
HISTORY_PATH = ROOT / "data" / "history-images.json"
HISTORY_OVERRIDES_PATH = ROOT / "data" / "history-overrides.json"
OUT_PATH = ROOT / "app" / "data" / "broadway-atlas.json"

SEATING_INDEX_URL = "https://groups.broadway.com/resource/seating-charts/"
GROSSES_SOURCE_URL = (
    "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/"
    "data/2020/2020-04-28/grosses.csv"
)

NAME_ALIASES = {
    "al-hirschfeld": ["Martin Beck Theatre", "Al Hirschfeld Theatre"],
    "ambassador": ["Ambassador Theatre"],
    "august-wilson": ["Virginia Theatre", "August Wilson Theatre"],
    "belasco": ["Belasco Theatre"],
    "bernard-b-jacobs": ["Royale Theatre", "Bernard B. Jacobs Theatre"],
    "booth": ["Booth Theatre"],
    "broadhurst": ["Broadhurst Theatre"],
    "broadway": ["Broadway Theatre"],
    "circle-in-the-square": ["Circle in the Square Theatre"],
    "ethel-barrymore": ["Ethel Barrymore Theatre"],
    "eugene-oneill": ["Eugene O'Neill Theatre"],
    "gershwin": ["Gershwin Theatre"],
    "helen-hayes": ["Helen Hayes Theatre", "Helen Hayes Theater"],
    "hudson": ["Hudson Theatre"],
    "imperial": ["Imperial Theatre"],
    "james-earl-jones": ["Cort Theatre"],
    "john-golden": ["John Golden Theatre"],
    "lena-horne": ["Brooks Atkinson Theatre"],
    "longacre": ["Longacre Theatre"],
    "lunt-fontanne": ["Lunt-Fontanne Theatre"],
    "lyceum": ["Lyceum Theatre"],
    "lyric": [
        "Ford Center for the Performing Arts",
        "Hilton Theatre",
        "Foxwoods Theatre",
        "Lyric Theatre",
    ],
    "majestic": ["Majestic Theatre"],
    "marquis": ["Marquis Theatre"],
    "minskoff": ["Minskoff Theatre"],
    "music-box": ["Music Box Theatre"],
    "nederlander": ["Nederlander Theatre"],
    "neil-simon": ["Neil Simon Theatre"],
    "new-amsterdam": ["New Amsterdam Theatre"],
    "palace": ["Palace Theatre"],
    "richard-rodgers": ["46th Street Theatre", "Richard Rodgers Theatre"],
    "samuel-j-friedman": ["Biltmore Theatre", "Samuel J. Friedman Theatre"],
    "gerald-schoenfeld": ["Plymouth Theatre", "Gerald Schoenfeld Theatre"],
    "shubert": ["Sam S. Shubert Theatre", "Shubert Theatre"],
    "st-james": ["St. James Theatre"],
    "stephen-sondheim": ["Henry Miller's Theatre", "Stephen Sondheim Theatre"],
    "studio-54": ["Studio 54"],
    "todd-haimes": ["American Airlines Theatre"],
    "vivian-beaumont": ["Vivian Beaumont Theater"],
    "walter-kerr": ["Ritz Theatre", "Walter Kerr Theatre"],
    "winter-garden": ["Winter Garden Theatre"],
}

IGNORED_LABELS = {
    "STAGE",
    "LEFT",
    "RIGHT",
    "BOX",
    "BOXES",
    "FRONT",
    "REAR",
    "LOGE",
    "ORCHESTRA",
    "MEZZANINE",
    "BALCONY",
    "SEATS",
    "OVERHANG",
    "THEATRE",
    "THEATER",
}


def word_center(word: dict, axis: str) -> float:
    if axis == "x":
        return (word["x0"] + word["x1"]) / 2
    return (word["top"] + word["bottom"]) / 2


def grouped_rows(words: list[dict], tolerance: float = 3) -> list[list[dict]]:
    rows: list[list[dict]] = []
    for word in sorted(words, key=lambda item: (item["top"], item["x0"])):
        for row in rows:
            if abs(row[0]["top"] - word["top"]) <= tolerance:
                row.append(word)
                break
        else:
            rows.append([word])
    return [sorted(row, key=lambda item: item["x0"]) for row in rows]


def numeric_words(row: list[dict]) -> list[dict]:
    return [word for word in row if re.fullmatch(r"\d+", word["text"])]


def label_words(row: list[dict]) -> list[dict]:
    return [
        word
        for word in row
        if re.fullmatch(r"[A-Z]{1,2}", word["text"])
        and word["text"] not in IGNORED_LABELS
    ]


def interpolate(start_x: float, end_x: float, count: int, index: int) -> float:
    if count <= 1:
        return (start_x + end_x) / 2
    return start_x + (end_x - start_x) * (index / (count - 1))


def side_numbers(first: int, last: int) -> list[int]:
    difference = abs(first - last)
    step = -2 if first > last and difference % 2 == 0 else 2 if difference % 2 == 0 else -1 if first > last else 1
    return list(range(first, last + step, step))


def center_numbers(first: int, last: int) -> list[int]:
    step = -1 if first > last else 1
    return list(range(first, last + step, step))


def box_numbers(first: int, last: int) -> list[int]:
    step = -1 if first > last else 1
    return list(range(first, last + step, step))


def add_segment(
    seats: list[dict],
    *,
    section: str,
    row_label: str,
    segment: str,
    start_word: dict,
    end_word: dict,
    numbers: list[int],
    y: float,
) -> None:
    for index, seat_number in enumerate(numbers):
        seats.append(
            {
                "section": section,
                "row": row_label,
                "seat": str(seat_number),
                "segment": segment,
                "x": round(interpolate(word_center(start_word, "x"), word_center(end_word, "x"), len(numbers), index), 2),
                "y": round(y, 2),
            }
        )


def section_from_header(text: str) -> str | None:
    upper = text.upper()
    if "ORCHESTRA" in upper:
        return "Orchestra"
    if "MEZZANINE" in upper:
        return "Mezzanine"
    if "BALCONY" in upper:
        return "Balcony"
    return None


def parse_geometry(pdf_path: Path) -> dict:
    with pdfplumber.open(pdf_path) as pdf:
        page = pdf.pages[0]
        words = page.extract_words(x_tolerance=2, y_tolerance=2)
        page_width = float(page.width)
        page_height = float(page.height)

    rows = grouped_rows(words)
    header_positions: list[tuple[float, str]] = []
    notes: list[str] = []
    address = ""
    for row in rows:
        text = " ".join(word["text"] for word in row).strip()
        section = section_from_header(text)
        if section and not numeric_words(row) and "OVERHANG" not in text.upper():
            header_positions.append((word_center(row[0], "y"), section))
        if "OVERHANG" in text.upper():
            notes.append(text)
        if not address and ("Street" in text or "Avenue" in text) and "broadway.com" not in text.lower():
            address = text

    orchestra_top = min(
        (position for position, section in header_positions if section == "Orchestra"),
        default=page_height * 0.42,
    )
    seats: list[dict] = []
    for row in rows:
        text = " ".join(word["text"] for word in row).strip()
        upper = text.upper()
        if any(token in upper for token in ("STREET", "AVENUE", "BROADWAY.COM", "PHONE", "FAX", "BETWEEN")):
            continue
        if not numeric_words(row) or not label_words(row):
            continue
        if word_center(row[0], "y") > page_height * 0.86:
            continue
        if section_from_header(text) and not numeric_words(row):
            continue

        y = round(median(word_center(word, "y") for word in row), 2)
        nums = numeric_words(row)
        labels = label_words(row)
        current_headers = [section for position, section in header_positions if position <= y]
        section = current_headers[-1] if current_headers else "Boxes"

        # Most Broadway charts print side sections on the outside and center seats as 101+.
        center_nums = [word for word in nums if int(word["text"]) >= 100]
        side_nums = [word for word in nums if int(word["text"]) < 100]
        center_x = page_width / 2
        left_nums = sorted([word for word in side_nums if word_center(word, "x") < center_x], key=lambda word: word["x0"])
        right_nums = sorted([word for word in side_nums if word_center(word, "x") >= center_x], key=lambda word: word["x0"])

        if y < orchestra_top or "BOX" in upper:
            if len(left_nums) >= 2:
                left_label = min(labels, key=lambda word: word_center(word, "x"))
                first, last = int(left_nums[0]["text"]), int(left_nums[1]["text"])
                add_segment(
                    seats,
                    section="Left Boxes",
                    row_label=left_label["text"],
                    segment="Left box",
                    start_word=left_nums[0],
                    end_word=left_nums[1],
                    numbers=box_numbers(first, last),
                    y=y,
                )
            if len(right_nums) >= 2:
                right_label = max(labels, key=lambda word: word_center(word, "x"))
                first, last = int(right_nums[-2]["text"]), int(right_nums[-1]["text"])
                add_segment(
                    seats,
                    section="Right Boxes",
                    row_label=right_label["text"],
                    segment="Right box",
                    start_word=right_nums[-2],
                    end_word=right_nums[-1],
                    numbers=box_numbers(first, last),
                    y=y,
                )
            continue

        row_label = min(labels, key=lambda word: abs(word_center(word, "x") - center_x))["text"]
        if len(left_nums) >= 2:
            first, last = int(left_nums[-2]["text"]), int(left_nums[-1]["text"])
            add_segment(
                seats,
                section=section,
                row_label=row_label,
                segment="House left",
                start_word=left_nums[-2],
                end_word=left_nums[-1],
                numbers=side_numbers(first, last),
                y=y,
            )
        if len(center_nums) >= 2:
            center_nums = sorted(center_nums, key=lambda word: word["x0"])
            first, last = int(center_nums[0]["text"]), int(center_nums[-1]["text"])
            add_segment(
                seats,
                section=section,
                row_label=row_label,
                segment="Center",
                start_word=center_nums[0],
                end_word=center_nums[-1],
                numbers=center_numbers(first, last),
                y=y,
            )
        if len(right_nums) >= 2:
            first, last = int(right_nums[0]["text"]), int(right_nums[1]["text"])
            add_segment(
                seats,
                section=section,
                row_label=row_label,
                segment="House right",
                start_word=right_nums[0],
                end_word=right_nums[1],
                numbers=side_numbers(first, last),
                y=y,
            )

    unique: dict[tuple[str, str, str, float, float], dict] = {}
    for seat in seats:
        key = (seat["section"], seat["row"], seat["seat"], seat["x"], seat["y"])
        unique[key] = seat
    seats = list(unique.values())
    if seats:
        map_center_x = median(seat["x"] for seat in seats)
        for rank, seat in enumerate(sorted(seats, key=lambda item: (item["y"], abs(item["x"] - map_center_x), item["x"]))):
            seat["rank"] = rank
    return {
        "page": {"width": round(page_width, 2), "height": round(page_height, 2)},
        "address": address,
        "notes": list(dict.fromkeys(notes)),
        "seats": seats,
    }


def clean_number(value: float | int | None) -> float | int | None:
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    if isinstance(value, float):
        return round(value, 4)
    return value


def empty_week(key: str) -> dict:
    return {
        "week_ending": key,
        "show": None,
        "theatre_name": None,
        "gross": None,
        "attendance": None,
        "capacity_pct": None,
        "avg_ticket_price": None,
        "top_ticket_price": None,
        "performances": None,
        "previews": None,
    }


def parse_weeks(grosses: pd.DataFrame, aliases: list[str], all_weeks: pd.DatetimeIndex) -> list[dict]:
    rows = grosses[grosses["theatre"].isin(aliases)].sort_values("week_ending")
    by_week: dict[str, list] = defaultdict(list)
    for row in rows.itertuples(index=False):
        by_week[row.week_ending.date().isoformat()].append(row)

    weeks: list[dict] = []
    for week in all_weeks:
        key = week.date().isoformat()
        matching = by_week.get(key)
        if not matching:
            weeks.append(empty_week(key))
            continue
        row = max(matching, key=lambda value: (value.weekly_gross or 0))
        weeks.append(
            {
                "week_ending": key,
                "show": row.show,
                "theatre_name": row.theatre,
                "gross": clean_number(row.weekly_gross),
                "attendance": clean_number(row.seats_sold),
                "capacity_pct": clean_number(row.pct_capacity),
                "avg_ticket_price": clean_number(row.avg_ticket_price),
                "top_ticket_price": clean_number(row.top_ticket_price),
                "performances": clean_number(row.performances),
                "previews": clean_number(row.previews),
            }
        )
    return weeks


def name_history(aliases: list[str], reference: dict) -> list[dict]:
    return [
        {
            "name": name,
            "start": str(reference[name]["first_week"]),
            "end": str(reference[name]["last_week"]),
        }
        for name in aliases
        if name in reference
    ]


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    reference = pd.read_csv(REFERENCE_PATH).set_index("theatre").to_dict("index")
    grosses = pd.read_csv(GROSSES_PATH, parse_dates=["week_ending"])
    all_weeks = pd.date_range(grosses["week_ending"].min(), grosses["week_ending"].max(), freq="W-SUN")
    history = json.loads(HISTORY_PATH.read_text(encoding="utf-8")) if HISTORY_PATH.exists() else {}
    history_overrides = json.loads(HISTORY_OVERRIDES_PATH.read_text(encoding="utf-8")) if HISTORY_OVERRIDES_PATH.exists() else {}
    prices = [value for value in grosses["avg_ticket_price"].tolist() if pd.notna(value) and value > 0]
    atlas: list[dict] = []

    for item in manifest:
        building_id = item["building_id"]
        aliases = NAME_ALIASES.get(building_id, [])
        capacity_rows = [reference[name] for name in aliases if name in reference]
        canonical_capacity = max((int(row["canonical_seats"]) for row in capacity_rows), default=None)
        if item.get("status") == "excluded":
            image_history = {**(history.get(building_id) or {}), **(history_overrides.get(building_id) or {})}
            atlas.append(
                {
                    "building_id": building_id,
                    "current_name": item["current_name"],
                    "status": "excluded",
                    "reason": item.get("reason", "Excluded from the proscenium model."),
                    "aliases": aliases,
                    "name_history": name_history(aliases, reference),
                    "weeks": parse_weeks(grosses, aliases, all_weeks),
                    "history_images": image_history,
                }
            )
            continue

        geometry = parse_geometry(ROOT / "data" / "raw" / "seat-charts" / f"{building_id}.pdf")
        extracted = len(geometry["seats"])
        delta = None if not canonical_capacity else round((extracted - canonical_capacity) / canonical_capacity, 4)
        geometry_status = "ready" if delta is not None and abs(delta) <= 0.05 else "review"
        weeks = parse_weeks(grosses, aliases, all_weeks)
        active = [week for week in weeks if week["show"] is not None]
        active_dates = [week["week_ending"] for week in active]
        initial_index = next((index for index, week in enumerate(weeks) if week["show"] is not None), len(weeks) // 2)
        chart_name = item["current_name"]
        image_history = {**(history.get(building_id) or {}), **(history_overrides.get(building_id) or {})}
        atlas.append(
            {
                "building_id": building_id,
                "current_name": chart_name,
                "chart_name": item["chart_name"],
                "status": geometry_status,
                "reason": "Seat count is within 5% of the supplied canonical capacity." if geometry_status == "ready" else "The published chart needs manual geometry review before this room can be treated as exact.",
                "aliases": aliases,
                "name_history": name_history(aliases, reference),
                "address": geometry["address"],
                "source_pdf": item["pdf_url"],
                "source_index": SEATING_INDEX_URL,
                "published_capacity": canonical_capacity,
                "extracted_seat_count": extracted,
                "capacity_delta_pct": delta,
                "date_start": weeks[0]["week_ending"],
                "date_end": weeks[-1]["week_ending"],
                "observed_start": min(active_dates) if active_dates else None,
                "observed_end": max(active_dates) if active_dates else None,
                "active_weeks": len(active),
                "dark_weeks": len(weeks) - len(active),
                "price_min": min(prices),
                "price_max": max(prices),
                "initial_index": initial_index,
                "notes": geometry["notes"],
                "page": geometry["page"],
                "seats": geometry["seats"],
                "weeks": weeks,
                "history_images": image_history,
            }
        )

    payload = {
        "metadata": {
            "source_pdf_index": SEATING_INDEX_URL,
            "grosses_source": GROSSES_SOURCE_URL,
            "capacity_reference": "data/theatre_capacity_reference.csv",
            "date_start": all_weeks[0].date().isoformat(),
            "date_end": all_weeks[-1].date().isoformat(),
            "week_count": len(all_weeks),
            "building_count": len(atlas),
            "ready_count": len([building for building in atlas if building.get("status") == "ready"]),
            "price_min": min(prices),
            "price_max": max(prices),
            "caveat": "Charts are current published layouts; renovations and historical seat changes are not reconstructed.",
        },
        "buildings": atlas,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {OUT_PATH.relative_to(ROOT)} with {len(atlas)} buildings and {payload['metadata']['ready_count']} ready geometries.")


if __name__ == "__main__":
    main()
