from __future__ import annotations

import json
import math
import re
from pathlib import Path
from statistics import median

import pandas as pd
import pdfplumber


ROOT = Path(__file__).resolve().parents[1]
PDF_PATH = ROOT / "data" / "raw" / "lyceum-seating.pdf"
GROSSES_PATH = ROOT / "data" / "raw" / "grosses.csv"
OUT_PATH = ROOT / "app" / "data" / "lyceum-room.json"

SEATING_SOURCE_URL = "https://media.broadway.com/mediaspot/Lyceum_BE_MORE_CHILL.pdf"
SEATING_INDEX_URL = "https://groups.broadway.com/resource/seating-charts/"
GROSSES_SOURCE_URL = (
    "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/"
    "data/2020/2020-04-28/grosses.csv"
)


def center(word: dict, axis: str) -> float:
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
    ignored = {"STAGE", "LEFT", "RIGHT", "BOXES", "ORCHESTRA", "MEZZANINE", "BALCONY"}
    return [
        word
        for word in row
        if re.fullmatch(r"[A-Z]{1,2}", word["text"]) and word["text"] not in ignored
    ]


def interpolate(start_x: float, end_x: float, count: int, index: int) -> float:
    if count <= 1:
        return (start_x + end_x) / 2
    return start_x + (end_x - start_x) * (index / (count - 1))


def side_numbers(first: int, last: int) -> list[int]:
    step = -2 if first > last else 2
    return list(range(first, last + step, step))


def center_numbers(first: int, last: int) -> list[int]:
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
                "x": round(interpolate(center(start_word, "x"), center(end_word, "x"), len(numbers), index), 2),
                "y": round(y, 2),
            }
        )


def parse_seats() -> dict:
    with pdfplumber.open(PDF_PATH) as pdf:
        page = pdf.pages[0]
        words = page.extract_words(x_tolerance=2, y_tolerance=2)

    rows = grouped_rows([word for word in words if 250 <= word["top"] <= 980])
    seats: list[dict] = []
    notes: list[str] = []
    section = "Boxes"

    for row in rows:
        text = " ".join(word["text"] for word in row)
        upper = text.upper()
        if "OVERHANGS" in upper:
            notes.append(text)
            continue
        if upper == "ORCHESTRA":
            section = "Orchestra"
            continue
        if upper == "MEZZANINE":
            section = "Mezzanine"
            continue
        if upper == "BALCONY":
            section = "Balcony"
            continue
        if not numeric_words(row) or not label_words(row):
            continue

        y = round(median(center(word, "y") for word in row), 2)
        nums = numeric_words(row)
        labels = label_words(row)
        row_section = "Boxes" if y < 415 else section

        if row_section == "Boxes":
            for side, num_filter, label_filter in (
                ("Left Boxes", lambda word: center(word, "x") < 170, lambda word: center(word, "x") < 220),
                ("Right Boxes", lambda word: center(word, "x") > 700, lambda word: center(word, "x") > 650),
            ):
                side_nums = [word for word in nums if num_filter(word)]
                side_labels = [word for word in labels if label_filter(word)]
                if len(side_nums) >= 2 and side_labels:
                    first, last = int(side_nums[0]["text"]), int(side_nums[1]["text"])
                    step = -1 if first > last else 1
                    add_segment(
                        seats,
                        section=side,
                        row_label=side_labels[0]["text"],
                        segment=side,
                        start_word=side_nums[0],
                        end_word=side_nums[1],
                        numbers=list(range(first, last + step, step)),
                        y=y,
                    )
            continue

        row_label_candidates = [
            word for word in labels if 250 <= center(word, "x") <= 330
        ] or labels
        row_label = row_label_candidates[0]["text"]

        left_nums = [word for word in nums if center(word, "x") < 285]
        center_nums_words = [word for word in nums if 300 <= center(word, "x") <= 570]
        right_nums = [word for word in nums if center(word, "x") > 585]

        if len(left_nums) >= 2:
            first, last = int(left_nums[0]["text"]), int(left_nums[1]["text"])
            add_segment(
                seats,
                section=row_section,
                row_label=row_label,
                segment="House left",
                start_word=left_nums[0],
                end_word=left_nums[1],
                numbers=side_numbers(first, last),
                y=y,
            )
        if len(center_nums_words) >= 2:
            first, last = int(center_nums_words[0]["text"]), int(center_nums_words[1]["text"])
            add_segment(
                seats,
                section=row_section,
                row_label=row_label,
                segment="Center",
                start_word=center_nums_words[0],
                end_word=center_nums_words[1],
                numbers=center_numbers(first, last),
                y=y,
            )
        if len(right_nums) >= 2:
            first, last = int(right_nums[0]["text"]), int(right_nums[1]["text"])
            add_segment(
                seats,
                section=row_section,
                row_label=row_label,
                segment="House right",
                start_word=right_nums[0],
                end_word=right_nums[1],
                numbers=side_numbers(first, last),
                y=y,
            )

    center_x = median(seat["x"] for seat in seats)
    for rank, seat in enumerate(sorted(seats, key=lambda item: (item["y"], abs(item["x"] - center_x), item["x"]))):
        seat["rank"] = rank

    ranked = sorted(seats, key=lambda item: (item["section"], item["row"], int(item["seat"])))
    seat_by_identity = {
        (seat["section"], seat["row"], seat["seat"], seat["x"], seat["y"]): seat for seat in seats
    }
    seats = [seat_by_identity[(seat["section"], seat["row"], seat["seat"], seat["x"], seat["y"])] for seat in ranked]

    return {
        "page": {"width": 874.29, "height": 1131.43},
        "notes": notes,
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


def parse_weeks() -> tuple[list[dict], dict]:
    grosses = pd.read_csv(GROSSES_PATH, parse_dates=["week_ending"])
    lyceum = grosses[grosses["theatre"].eq("Lyceum Theatre")].copy()
    lyceum = lyceum.sort_values("week_ending")

    by_week = {
        row.week_ending.date().isoformat(): row
        for row in lyceum.itertuples(index=False)
    }
    all_weeks = pd.date_range(
        grosses["week_ending"].min(),
        grosses["week_ending"].max(),
        freq="W-SUN",
    )

    weeks: list[dict] = []
    for week in all_weeks:
        key = week.date().isoformat()
        row = by_week.get(key)
        if row is None:
            weeks.append(
                {
                    "week_ending": key,
                    "show": None,
                    "gross": None,
                    "attendance": None,
                    "capacity_pct": None,
                    "avg_ticket_price": None,
                    "top_ticket_price": None,
                    "performances": None,
                    "previews": None,
                }
            )
            continue
        weeks.append(
            {
                "week_ending": key,
                "show": row.show,
                "gross": clean_number(row.weekly_gross),
                "attendance": clean_number(row.seats_sold),
                "capacity_pct": clean_number(row.pct_capacity),
                "avg_ticket_price": clean_number(row.avg_ticket_price),
                "top_ticket_price": clean_number(row.top_ticket_price),
                "performances": clean_number(row.performances),
                "previews": clean_number(row.previews),
            }
        )

    prices = [
        week["avg_ticket_price"]
        for week in weeks
        if week["avg_ticket_price"] is not None and week["avg_ticket_price"] > 0
    ]
    capacities = [week["capacity_pct"] for week in weeks if week["capacity_pct"] is not None]
    initial_index = next(
        index
        for index, week in enumerate(weeks)
        if week["week_ending"] == "2017-03-12"
    )
    stats = {
        "date_start": weeks[0]["week_ending"],
        "date_end": weeks[-1]["week_ending"],
        "active_weeks": len([week for week in weeks if week["show"] is not None]),
        "dark_weeks": len([week for week in weeks if week["show"] is None]),
        "price_min": min(prices),
        "price_max": max(prices),
        "capacity_min": min(capacities),
        "capacity_max": max(capacities),
        "initial_index": initial_index,
    }
    return weeks, stats


def main() -> None:
    geometry = parse_seats()
    weeks, stats = parse_weeks()

    published_capacity = 922
    extracted_count = len(geometry["seats"])
    payload = {
        "metadata": {
            "theatre": "Lyceum Theatre",
            "address": "149 West 45th Street",
            "source_pdf": SEATING_SOURCE_URL,
            "source_index": SEATING_INDEX_URL,
            "grosses_source": GROSSES_SOURCE_URL,
            "published_capacity": published_capacity,
            "extracted_seat_count": extracted_count,
            "capacity_delta_pct": round((extracted_count - published_capacity) / published_capacity, 4),
            "caveat": "Seat geometry is from the current published Broadway.com chart; historical renovations are not reflected.",
            **stats,
        },
        "page": geometry["page"],
        "notes": geometry["notes"],
        "seats": geometry["seats"],
        "weeks": weeks,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(
        f"Wrote {OUT_PATH.relative_to(ROOT)} with {extracted_count} seats "
        f"and {len(weeks)} explicit weeks."
    )


if __name__ == "__main__":
    main()
