from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ATLAS_PATH = ROOT / "app" / "data" / "broadway-atlas.json"
SOUNDTRACK_PATH = ROOT / "app" / "data" / "show-songs.json"
WEEKLY_OVERRIDES_PATH = ROOT / "app" / "data" / "broadway-weekly-overrides.json"
OUT_PATH = ROOT / "app" / "data" / "broadway-productions.json"

WEEKLY_SOURCE = (
    "https://raw.githubusercontent.com/rfordatascience/tidytuesday/main/"
    "data/2020/2020-04-28/grosses.csv"
)
IBDB_SOURCE = "https://www.ibdb.com/"


def clean(value):
    return value if value is not None else None


def summarize_observations(observations: list[dict]) -> dict:
    capacities = [item["capacity_pct"] for item in observations if item["capacity_pct"] is not None]
    prices = [item["avg_ticket_price"] for item in observations if item["avg_ticket_price"] is not None]
    gross_observations = [item for item in observations if item["gross"] is not None]
    attendance_observations = [item for item in observations if item["attendance"] is not None]
    return {
        "first_week": observations[0]["week_ending"],
        "last_week": observations[-1]["week_ending"],
        "weeks_recorded": len(observations),
        "performances": sum(item["performances"] or 0 for item in observations),
        "attendance": sum(item["attendance"] or 0 for item in observations),
        "gross": round(sum(item["gross"] or 0 for item in observations), 2),
        "mean_capacity_pct": round(sum(capacities) / len(capacities), 4) if capacities else None,
        "mean_avg_ticket_price": round(sum(prices) / len(prices), 2) if prices else None,
        "peak_capacity_pct": max(capacities) if capacities else None,
        "peak_gross": max((item["gross"] for item in gross_observations), default=None),
        "peak_gross_week": max(gross_observations, key=lambda item: item["gross"])["week_ending"] if gross_observations else None,
        "peak_attendance": max((item["attendance"] for item in attendance_observations), default=None),
        "peak_attendance_week": max(attendance_observations, key=lambda item: item["attendance"])["week_ending"] if attendance_observations else None,
    }


def build_runs(observations: list[dict]) -> list[dict]:
    runs: list[list[dict]] = []
    for observation in observations:
        if not runs:
            runs.append([observation])
            continue
        previous = runs[-1][-1]
        if observation["week_index"] == previous["week_index"] + 1:
            runs[-1].append(observation)
        else:
            runs.append([observation])

    return [
        {
            "start": run[0]["week_ending"],
            "end": run[-1]["week_ending"],
            "weeks_recorded": len(run),
            "performances": sum(item["performances"] or 0 for item in run),
        }
        for run in runs
    ]


def main() -> None:
    atlas = json.loads(ATLAS_PATH.read_text())
    soundtrack = json.loads(SOUNDTRACK_PATH.read_text())
    weekly_overrides = json.loads(WEEKLY_OVERRIDES_PATH.read_text()) if WEEKLY_OVERRIDES_PATH.exists() else {}
    productions: list[dict] = []
    theatre_production_ids: dict[str, list[str]] = {
        building["building_id"]: [] for building in atlas["buildings"]
    }

    for building in atlas["buildings"]:
        by_show: dict[str, list[dict]] = defaultdict(list)
        weeks = weekly_overrides.get(building["building_id"], {}).get("weeks", building["weeks"])
        for week_index, week in enumerate(weeks):
            if not week["show"]:
                continue
            by_show[week["show"]].append(
                {
                    "week_index": week_index,
                    "week_ending": week["week_ending"],
                    "theatre_name": week.get("theatre_name"),
                    "gross": clean(week.get("gross")),
                    "attendance": clean(week.get("attendance")),
                    "capacity_pct": clean(week.get("capacity_pct")),
                    "avg_ticket_price": clean(week.get("avg_ticket_price")),
                    "performances": clean(week.get("performances")),
                    "previews": clean(week.get("previews")),
                }
            )

        for title, observations in sorted(by_show.items(), key=lambda item: item[1][0]["week_ending"]):
            production_id = f"{building['building_id']}--{title.lower().replace('&', 'and')}"
            production_id = "".join(character if character.isalnum() else "-" for character in production_id).strip("-")
            song = soundtrack.get(title)
            record = {
                "id": production_id,
                "theatre_id": building["building_id"],
                "theatre_name": building["current_name"],
                "historical_theatre_names": sorted({
                    observation["theatre_name"]
                    for observation in observations
                    if observation["theatre_name"]
                }),
                "title": title,
                "kind": "musical" if song else "production",
                "metadata_status": "soundtrack-curated" if song else "weekly-archive-only",
                "stats": summarize_observations(observations),
                "runs": build_runs(observations),
                "week_indices": [observation["week_index"] for observation in observations],
                "soundtrack": song,
                "sources": {
                    "weekly_archive": WEEKLY_SOURCE,
                    "production_metadata": IBDB_SOURCE,
                },
            }
            productions.append(record)
            theatre_production_ids[building["building_id"]].append(production_id)

    payload = {
        "metadata": {
            "title": "Broadway production index",
            "scope": "Current Broadway houses represented in the theatre atlas",
            "date_start": atlas["metadata"]["date_start"],
            "date_end": atlas["metadata"]["date_end"],
            "theatre_count": len(atlas["buildings"]),
            "production_count": len(productions),
            "weekly_source": WEEKLY_SOURCE,
            "production_metadata_source": IBDB_SOURCE,
            "notes": [
                "A production is grouped by title within a theatre; non-contiguous title periods are preserved as separate runs.",
                "Weekly records are derived from the Broadway grosses archive and do not invent missing weeks.",
                "IBDB is the next enrichment source for production dates, creative credits, images, and descriptions.",
            ],
        },
        "theatre_production_ids": dict(theatre_production_ids),
        "productions": productions,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {len(productions)} production records across {len(theatre_production_ids)} theatres to {OUT_PATH}")


if __name__ == "__main__":
    main()
