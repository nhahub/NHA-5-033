# Architecture

## 1. Goals

Serapis has four jobs:

1. show Alexandria through **two complementary views**: a 3D model map and a real Leaflet map;
2. move through **five historical eras** without losing spatial context;
3. open **20 3D reconstructions** with enough interaction to inspect the monument;
4. identify a landmark from a photo **without exposing the AI key** to the browser.

The design is deliberately small: one Python service, one static frontend, one data file shared by both.

## 2. System context

```mermaid
flowchart TB
    subgraph Browser
        UI[HTML / CSS / ES modules]
        WORLD[3D model map]
        MAP[Leaflet map]
        MODELS[3D iframes]
    end

    subgraph Server
        API[FastAPI]
        STATIC[StaticFiles: web/]
        AIS[Gemini service]
        DATA[(landmarks.json)]
    end

    subgraph External
        TILES[Esri tiles]
        FONTS[Google Fonts]
        THREE[Three.js CDN]
        GEMINI[Google Gemini]
    end

    UI --> API
    MAP --> TILES
    UI --> FONTS
    MODELS --> THREE
    API --> STATIC
    API --> AIS
    API --> DATA
    AIS --> GEMINI
```

## 3. Runtime components

### 3.1 Static frontend

`web/` is served by FastAPI at `/`. There is no build step and no Node dependency.

| Module | Responsibility |
| --- | --- |
| `web/index.html` | Semantic shell and dialogs |
| `web/js/data.js` | Loads `web/data/landmarks.json`, resolves entities |
| `web/js/map.js` | Leaflet map, markers, labels, basemaps, focus |
| `web/js/world.js` | 3D model map: coast, city, animated sea and one monument per landmark |
| `web/js/app.js` | UI state, 3D/real-map switching, era slider, detail, compare, AI, i18n |
| `web/js/i18n.js` | Generated translations and formatting helpers |
| `web/js/procedural-models.js` | Shared builders for the four procedural landmarks and the 3D map |
| `web/models/*.html` | 16 supplied reconstructions |
| `web/models/procedural.html` | Viewer for the four procedural models |

### 3.2 API

`app/main.py` exposes:

- `GET /api/health`
- `GET /api/config`
- `GET /api/landmarks`
- `POST /api/identify`
- static files at `/`

It validates content types and image bytes, limits upload size, normalises images with Pillow, applies a per-client rate limit, and adds basic security headers.

### 3.3 AI service

`app/ai.py` implements two calls:

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as FastAPI
    participant G as Gemini
    participant D as Gold data

    B->>A: POST /api/identify (image, lang)
    A->>A: validate + re-encode image
    A->>G: image + 14 standing candidates
    G-->>A: {landmark_id, confidence, reason}
    A->>A: validate ID + threshold
    A->>G: curated facts for the match
    G-->>A: {summary, daily_life, people_events}
    A->>D: resolve names, era, people, events
    A-->>B: matched result + analysis
```

The second stage receives **no image** and only curated facts. That keeps the story grounded and makes the result cheap to regenerate.

## 4. Data flow

```mermaid
flowchart LR
    RAW[data/raw/alexandria_places.jsonl] --> CUR[data/curated/landmarks.json]
    BASE[data/curated/base.json] --> CUR
    CUR --> VAL[scripts/build_dataset.py]
    VAL --> GOLD[data/gold/landmarks.json + csv + stats]
    VAL --> WEBDATA[web/data/landmarks.json]
    I18N[data/curated/i18n.json] --> GI18N[scripts/build_i18n.py]
    GI18N --> WEBJS[web/js/i18n.js]
```

The browser and the API read the same generated `web/data/landmarks.json`. This avoids two definitions of a landmark.

## 5. Map design

### 5.1 3D model map (default)

- Three.js city diorama with a stylised Alexandria coastline and a raised Pharos island.
- Each landmark is placed by projecting its real WGS84 coordinate into the scene. Sites that share almost the same ground point are decluttered with a small deterministic display offset; the Real map and the stored coordinates remain exact.
- Submerged monuments stay on their true harbour positions, sit below the water surface and are kept clear of the Pharos island.
- Landmarks use a low-poly reconstruction from `procedural-models.js`; the four procedural landmarks use the same builders as their detail viewer.
- The default camera is a high, map-like view. Auto-rotation is disabled so labels remain stable, and labels try above, below and side placements before hiding.
- Labels are HTML overlays with collision handling; clicking a model or label opens the detail drawer.
- The camera focuses the selected monument and leaves room for the drawer.

### 5.2 Real map

- Leaflet 1.9, no API key.
- Centre: Alexandria (31.2001, 29.9187), initial zoom 13.
- Bounds keep the user in the Alexandria area.
- Basemaps: Esri Dark Gray Canvas + reference labels, Esri World Street Map, Esri World Imagery.
- Reference labels are hidden above zoom 14 so they do not become oversized when the map focuses a single marker.
- Markers use era-derived accents and status dots. Labels are laid out with a collision check and hide under the fixed panels.
- `focusLandmark` offsets the map centre so the selected marker is visible beside the detail drawer.

## 6. 3D strategy

The supplied reconstructions are complete HTML pages with their own camera, HUD and controls. Rather than rewriting them:

- each model is embedded in an iframe;
- the inline drawer injects CSS that hides the full-page HUD so the monument is visible;
- the **full screen** and **open in new tab** buttons expose the original controls and modes;
- the procedural viewer keeps its canvas CSS size in sync with the device-pixel-ratio backing store, so models stay centred on high-DPI screens;
- four missing monuments are built procedurally in `procedural-models.js`.

This preserves the original work while fitting it into a 250 px drawer.

## 7. State and interaction

Client state is intentionally local:

```js
{
  lang, year, selected, tab,
  compare: [a, b], compareOpen,
  aiFile, aiData, aiBusy, aiEnabled, aiModel
}
```

Era changes are a single number (`year`). Visibility is derived:

```text
from <= year <= (to ?? present)
```

The landmark rail, marker layer and era copy are all derived from that value.

## 8. Internationalisation

- English is the source of truth.
- Arabic is RTL; French and German are LTR.
- `data/curated/i18n.json` is the editable UI dictionary.
- `scripts/build_i18n.py` generates `web/js/i18n.js`.
- The 3D pages keep their own language content; the shell and data are localised.

## 9. Security

- Key only in server environment.
- `.env` ignored by Git.
- Upload type, size and image validity checks.
- EXIF is stripped during re-encoding.
- Per-client in-memory rate limit.
- AI candidates restricted to 14 standing sites.
- No uploaded image is persisted.

## 10. Trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| No frontend build tool | Easy for the team to edit and submit | No bundling/TypeScript |
| Iframes for supplied models | Keeps original interactions intact | Model UI must be hidden in the drawer |
| In-process rate limiter | Zero external dependency | Not shared across workers |
| JSON file instead of a database | Simple, portable, reviewable | Manual rebuild for changes |
| Gemini two-stage | Grounded, localised story | One extra model call per match |
| Esri tiles | No API key, reliable | Attribution required; external dependency |
