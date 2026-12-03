# Data model and curation

## 1. Source of truth

```text
data/curated/landmarks.json
```

This is the editable canonical file. It contains:

- `meta`
- `eras`
- `landmarks`
- `people`
- `events`
- `pairs`

`data/raw/alexandria_places.jsonl` is the research input. It supplies the original Alexandria Places records, Wikipedia text, coordinates and URLs. `data/curated/base.json` is the exported prototype content used during the rebuild.

The generated files are:

```text
data/gold/landmarks.json
data/gold/landmarks.csv
data/gold/stats.json
web/data/landmarks.json
web/data/stats.json
```

The browser and API read `web/data/landmarks.json`.

## 2. Counts

| Entity | Count |
| --- | ---: |
| Eras | 5 |
| Landmarks | 20 |
| People | 14 |
| Events | 22 |
| Comparison pairs | 7 |
| AI-eligible landmarks | 14 |

## 3. Era schema

```json
{
  "id": "ptolemaic",
  "name": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "short": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "from": -305,
  "to": -30,
  "year": -250,
  "desc": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "life": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "tagline": { "en": "...", "ar": "...", "fr": "...", "de": "..." }
}
```

`year` is the representative year used by the era chip and the initial slider position.

## 4. Landmark schema

```json
{
  "id": "qaitbay",
  "kind": "fortress",
  "era": "islamic",
  "from": 1477,
  "to": null,
  "status": "extant",
  "lat": 31.2137,
  "lon": 29.8854,
  "name": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "builder": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "story": { "en": "...", "ar": "...", "fr": "...", "de": "..." },
  "people": ["qaitbay"],
  "events": ["qaitbayBuilt"],
  "pair": "pharos",
  "model": "models/qaitbay.html",
  "modelType": "html",
  "features": ["orbit", "animated", "modes"],
  "priority": 5,
  "ai": true,
  "wiki": { "en": "...", "ar": "..." },
  "coordsNote": "..."
}
```

### Rules enforced by `scripts/build_dataset.py`

- unique IDs across each entity type;
- every `era`, `people`, `events` and `pair` reference resolves;
- `lat`/`lon` are present and in the Alexandria bounding box;
- every landmark has a model path that exists;
- `ai` is false for `lost` and `submerged` landmarks;
- `from <= to` when `to` is not null;
- all four language keys exist for user-facing text.

## 5. Coordinates

Coordinates are WGS84 decimal degrees, stored as `lat` then `lon` in JSON. They are used directly by Leaflet.

The bounding box used for validation is approximately:

```text
lat 31.10 – 31.32
lon 29.75 – 30.10
```

Examples:

| Landmark | Latitude | Longitude |
| --- | ---: | ---: |
| Pharos / Qaitbay site | 31.2137 | 29.8854 |
| Bibliotheca Alexandrina | 31.2089 | 29.9092 |
| Pompey's Pillar | 31.1849 | 29.8992 |
| Catacombs of Kom el-Shoqafa | 31.1787 | 29.8931 |
| Montaza Palace | 31.2885 | 30.0160 |

## 6. AI eligibility

The AI index uses only standing sites:

```text
mustafa-kamel, catacombs, theatre, cisterns, pompey,
abu-abbas, qaitbay, ras-eltin, graeco-museum, montaza,
royal-jewellery, stanley, new-library, national-museum
```

Excluded:

```text
serapeum, sunken-city, heptastadion, old-library,
pharos, cleopatra-palace
```

Why: a present-day photograph cannot show a lost or submerged structure. It could show a later building on the same footprint (Qaitbay over Pharos), which is why Qaitbay is a separate candidate.

## 7. Adding a landmark

1. Add the object to `data/curated/landmarks.json`.
2. Add its 3D page under `web/models/` or use a `procedural:*` model.
3. Add any new people/events to the same file.
4. Run:

```powershell
python scripts/build_dataset.py
```

5. Refresh the browser. The map, rail and API update from the generated JSON.

## 8. Changing UI text

Edit:

```text
data/curated/i18n.json
```

Then run:

```powershell
python scripts/build_i18n.py
```

Do not edit `web/js/i18n.js` directly; it is generated.

## 9. Provenance and caution

- Historical dates are approximate.
- Some lost monuments share a coordinate with their successor (Pharos/Qaitbay, old/new Library).
- The 3D models are interpretive reconstructions.
- Always cite the original source when reusing a Wikipedia extract or a supplied model.
