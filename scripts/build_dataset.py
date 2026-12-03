"""Validate and export the Serapis gold dataset.

Inputs
------
data/curated/landmarks.json
data/raw/alexandria_places.jsonl

Outputs
-------
data/gold/landmarks.json       (full validated dataset)
data/gold/landmarks.csv        (flat table for analysis / BI tools)
data/gold/stats.json           (dataset statistics)
web/data/landmarks.json        (same JSON served by the web app)
web/data/stats.json

Run:
    python scripts/build_dataset.py
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CURATED = ROOT / "data" / "curated" / "landmarks.json"
RAW = ROOT / "data" / "raw" / "alexandria_places.jsonl"
GOLD = ROOT / "data" / "gold" / "landmarks.json"
GOLD_CSV = ROOT / "data" / "gold" / "landmarks.csv"
STATS = ROOT / "data" / "gold" / "stats.json"
WEB_DATA = ROOT / "web" / "data" / "landmarks.json"
WEB_STATS = ROOT / "web" / "data" / "stats.json"

LANGS = ("en", "ar", "fr", "de")
PROCEDURAL_KINDS = {"serapeum", "montaza", "museum", "heptastadion"}
BBOX = {"lon_min": 29.75, "lon_max": 30.10, "lat_min": 31.10, "lat_max": 31.32}


def fail(msg: str) -> None:
    raise SystemExit(f"[validation] {msg}")


def main() -> None:
    data = json.loads(CURATED.read_text(encoding="utf-8"))
    raw = {}
    for line in RAW.read_text(encoding="utf-8").splitlines():
        if line.strip():
            row = json.loads(line)
            raw[row["place"]] = row

    landmarks = data["landmarks"]
    people = {p["id"] for p in data["people"]}
    events = {e["id"] for e in data["events"]}
    eras = {e["id"] for e in data["eras"]}

    ids = set()
    for lm in landmarks:
        lid = lm.get("id")
        if not lid:
            fail("landmark without id")
        if lid in ids:
            fail(f"duplicate landmark id: {lid}")
        ids.add(lid)

        for field in ("name", "builder", "story"):
            if field not in lm:
                fail(f"{lid}: missing {field}")
            for lang in LANGS:
                if not (lm[field].get(lang) or "").strip():
                    fail(f"{lid}: missing {field}.{lang}")

        if lm.get("era") not in eras:
            fail(f"{lid}: unknown era {lm.get('era')}")

        lon, lat = float(lm["lon"]), float(lm["lat"])
        if not (BBOX["lon_min"] <= lon <= BBOX["lon_max"] and BBOX["lat_min"] <= lat <= BBOX["lat_max"]):
            fail(f"{lid}: coordinate outside Alexandria bbox ({lon}, {lat})")

        for pid in lm.get("people", []):
            if pid not in people:
                fail(f"{lid}: unknown person {pid}")
        for eid in lm.get("events", []):
            if eid not in events:
                fail(f"{lid}: unknown event {eid}")

        model = lm.get("model")
        if not model:
            fail(f"{lid}: no 3D model")
        if model.startswith("procedural:"):
            kind = model.split(":", 1)[1]
            if kind not in PROCEDURAL_KINDS:
                fail(f"{lid}: unknown procedural model {kind}")
        else:
            model_path = ROOT / "web" / model
            if not model_path.exists():
                fail(f"{lid}: missing model file {model_path}")

        if lm.get("status") not in {"extant", "lost", "submerged"}:
            fail(f"{lid}: invalid status {lm.get('status')}")
        if lm.get("status") != "extant" and lm.get("ai"):
            fail(f"{lid}: lost/submerged landmarks must not be AI candidates")

        # Merge the Wikipedia links from the collected records if needed.
        record = lm.get("wiki", {}).get("record")
        if record and record in raw:
            row = raw[record]
            lm.setdefault("wiki", {})
            lm["wiki"].setdefault("ar", row.get("url"))
            lm["wiki"].setdefault("en", row.get("url_en") or row.get("url"))
            if row.get("coords_note") and not lm.get("coordsNote"):
                lm["coordsNote"] = row["coords_note"]

    for pair in data["pairs"]:
        if pair["a"] not in ids or pair["b"] not in ids:
            fail(f"pair references unknown landmark: {pair}")
        if pair["a"] == pair["b"]:
            fail(f"pair repeats the same landmark: {pair}")

    # Stable order for UI: chronology, then priority.
    landmarks.sort(key=lambda x: (x["from"], -int(x.get("priority", 0)), x["id"]))
    data["landmarks"] = landmarks
    data["meta"]["generatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    data["meta"]["counts"] = {
        "eras": len(data["eras"]),
        "landmarks": len(landmarks),
        "people": len(data["people"]),
        "events": len(data["events"]),
        "pairs": len(data["pairs"]),
        "aiCandidates": sum(1 for lm in landmarks if lm.get("ai")),
    }

    rows = []
    for lm in landmarks:
        rows.append(
            {
                "id": lm["id"],
                "name_en": lm["name"]["en"],
                "name_ar": lm["name"]["ar"],
                "era": lm["era"],
                "from_year": lm["from"],
                "to_year": lm["to"],
                "status": lm["status"],
                "lat": lm["lat"],
                "lon": lm["lon"],
                "model": lm["model"],
                "model_type": lm["modelType"],
                "ai_eligible": bool(lm.get("ai")),
                "wiki_ar": lm.get("wiki", {}).get("ar"),
                "wiki_en": lm.get("wiki", {}).get("en"),
            }
        )
    df = pd.DataFrame(rows)
    stats = {
        "generatedAt": data["meta"]["generatedAt"],
        "counts": data["meta"]["counts"],
        "byEra": df.groupby("era").size().to_dict(),
        "byStatus": df.groupby("status").size().to_dict(),
        "byModelType": df.groupby("model_type").size().to_dict(),
        "aiEligible": int(df["ai_eligible"].sum()),
        "bbox": BBOX,
        "coordinateSystem": "WGS84 / EPSG:4326",
        "sources": {
            "records": len(raw),
            "curatedLandmarks": len(landmarks),
            "wikipediaLinks": int(df["wiki_ar"].notna().sum()),
        },
    }

    GOLD.parent.mkdir(parents=True, exist_ok=True)
    WEB_DATA.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    GOLD.write_text(payload, encoding="utf-8")
    WEB_DATA.write_text(payload, encoding="utf-8")
    df.to_csv(GOLD_CSV, index=False, encoding="utf-8-sig")
    stats_payload = json.dumps(stats, ensure_ascii=False, indent=2)
    STATS.write_text(stats_payload, encoding="utf-8")
    WEB_STATS.write_text(stats_payload, encoding="utf-8")

    print(f"OK  {len(landmarks)} landmarks, {len(data['people'])} people, {len(data['events'])} events")
    print(f"OK  AI candidates: {stats['aiEligible']}")
    print(f"OK  wrote {GOLD.relative_to(ROOT)}")
    print(f"OK  wrote {WEB_DATA.relative_to(ROOT)}")
    print(f"OK  wrote {GOLD_CSV.relative_to(ROOT)}")
    print(f"OK  wrote {STATS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
