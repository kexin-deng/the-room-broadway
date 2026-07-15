from __future__ import annotations

import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = ROOT / "data" / "seating_manifest.json"
OUT_PATH = ROOT / "data" / "history-images.json"

ALIASES = {
    "al-hirschfeld": "Martin Beck Theatre New York",
    "bernard-b-jacobs": "Bernard B Jacobs Theatre New York",
    "lena-horne": "Brooks Atkinson Theatre New York",
    "todd-haimes": "American Airlines Theatre New York",
    "gerald-schoenfeld": "Gerald Schoenfeld Theatre New York",
    "shubert": "Shubert Theatre New York",
}


def query_commons(query: str) -> list[dict]:
    params = {
        "action": "query",
        "generator": "search",
        "gsrsearch": query,
        "gsrnamespace": "6",
        "gsrlimit": "12",
        "prop": "imageinfo",
        "iiprop": "url|extmetadata",
        "format": "json",
        "origin": "*",
        "maxlag": "5",
    }
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "TheRoom/1.0"})
            with urllib.request.urlopen(request, timeout=45) as response:
                data = json.load(response)
            break
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == 4:
                return []
            time.sleep(4 * (attempt + 1))
    else:
        return []

    results: list[dict] = []
    for page in data.get("query", {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        metadata = info.get("extmetadata", {})
        raw_date = metadata.get("DateTimeOriginal", metadata.get("DateTime", {})).get("value", "")
        year_match = re.search(r"(18|19|20)\d{2}", raw_date)
        results.append(
            {
                "title": page.get("title", "").removeprefix("File:"),
                "url": info.get("url"),
                "page_url": info.get("descriptionurl"),
                "year": int(year_match.group(0)) if year_match else None,
                "license": metadata.get("LicenseShortName", {}).get("value"),
            }
        )
    return [result for result in results if result.get("url")]


def choose_images(rows: list[dict]) -> tuple[dict | None, dict | None]:
    dated = [row for row in rows if row.get("year")]
    current = max(dated, key=lambda row: row["year"]) if dated else (rows[0] if rows else None)
    historic_candidates = [row for row in dated if row["year"] < 2000]
    historic = min(historic_candidates, key=lambda row: row["year"]) if historic_candidates else None
    return current, historic


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    existing = json.loads(OUT_PATH.read_text(encoding="utf-8")) if OUT_PATH.exists() else {}
    for item in manifest:
        if item.get("status") == "excluded" or item["building_id"] in existing:
            continue
        query = ALIASES.get(item["building_id"], item["current_name"] + " New York")
        rows = query_commons(query)
        current, historic = choose_images(rows)
        existing[item["building_id"]] = {"query": query, "current": current, "historic": historic}
        OUT_PATH.write_text(json.dumps(existing, separators=(",", ":")), encoding="utf-8")
        print(item["building_id"], current and current.get("year"), historic and historic.get("year"))
        time.sleep(2.5)


if __name__ == "__main__":
    main()
