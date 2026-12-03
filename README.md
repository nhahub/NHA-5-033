# Serapis — The Alexandria Time Machine

**Serapis** is an interactive heritage map of Alexandria, Egypt. It follows the city across five historical eras on a real WGS84 map and on a 3D model map, opens **20 landmark reconstructions in 3D**, connects each place to its people and events, and can identify a landmark from a photo with **Google Gemini**.

The name comes from **Serapis**, the guardian god of Alexandria. The project was built for the DEPI initiative and is packaged as a single, GitHub-ready folder.

<p align="center">
  <img src="assets/screenshots/01-intro.png" alt="Serapis intro screen" width="900">
</p>

---

## At a glance

| Item | Value |
| --- | --- |
| Historical eras | 5: Ptolemaic, Roman, Islamic, Muhammad Ali, Contemporary |
| Landmarks | 20, with real latitude/longitude |
| 3D reconstructions | 16 supplied HTML models + 4 procedural Three.js models |
| People | 14 |
| Events | 22 |
| Comparison pairs | 7 curated pairs |
| AI-eligible landmarks | 14 standing sites (lost/submerged sites are excluded) |
| Languages | English, Arabic, French, German |
| Map | Three.js 3D model map (decluttered, map-like camera) + Leaflet with Esri Dark Gray, Streets and World Imagery |
| Backend | FastAPI + Gemini (`google-genai`) |
| Presentation | Editable PowerPoint in `presentation/` |

> **AI is optional for the demo.** Without a Gemini key the site still runs. The bundled Qaitbay sample shows a clearly labelled demo result; live uploads return a configuration message.

---

## Screenshots

| Map | Landmark + 3D |
| --- | --- |
| ![Map of Alexandria](assets/screenshots/02-map.png) | ![Citadel of Qaitbay](assets/screenshots/03-detail.png) |

| Compare | Gemini identification |
| --- | --- |
| ![Compare places](assets/screenshots/04-compare.png) | ![AI result](assets/screenshots/05-ai.png) |

| Arabic / RTL | Mobile |
| --- | --- |
| ![Arabic interface](assets/screenshots/06-arabic.png) | ![Mobile layout](assets/screenshots/08-mobile.png) |

---

## Quick start

### 1. Requirements

- Python **3.11+** (tested on Python 3.13)
- Internet access for the map tiles, Google Fonts, the 3D libraries and Gemini
- A Gemini API key only if you want live photo identification

### 2. Install

```powershell
cd serapis
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
copy .env.example .env
```

macOS / Linux:

```bash
cd serapis
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

### 3. Add a key (optional)

Edit `.env`:

```dotenv
GEMINI_API_KEY=your-new-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

**Never commit `.env`.** The browser never receives this key. The old key that may have circulated with the prototype must be revoked in Google AI Studio.

### 4. Run

```powershell
uvicorn app.main:app --reload
```

Open <http://127.0.0.1:8000>.

### 5. Test

```powershell
pytest
```

---

## How it works

```mermaid
flowchart LR
    U[Browser: HTML/CSS/JS] -->|GET /| F[FastAPI static site]
    U -->|GET /data/landmarks.json| D[Gold dataset]
    U -->|POST /api/identify| A[Gemini service]
    A -->|stage 1: identify| G[Gemini vision]
    A -->|stage 2: localised story| G
    A -->|validated result| U
    D -->|20 landmarks / 5 eras| U
    D -->|14 standing candidates| A
```

### Frontend

- `web/index.html` — map shell, era panel, landmark rail, detail drawer, compare modal, AI modal, intro.
- `web/js/map.js` - Leaflet map, real coordinates, custom markers, collision-aware labels, basemap switching.
- `web/js/world.js` - the 3D model map: stylised Alexandria, animated sea, one 3D monument per landmark, projected from real coordinates with a small declutter offset for nearby sites.
- `web/js/app.js` - state, 3D/real-map switching, era slider, tabs, compare slots, AI flow, language switching.
- `web/js/data.js` — loads the gold JSON and exposes helpers.
- `web/js/i18n.js` — generated from `data/curated/i18n.json`.
- `web/models/*.html` — the 16 supplied reconstructions, unchanged.
- `web/models/procedural.html` + `web/js/procedural-models.js` — four additional Three.js models.

### Backend

- `app/main.py` — FastAPI routes, static site, upload validation, rate limiting, security headers.
- `app/ai.py` — two-stage Gemini flow, image normalisation, JSON parsing, fallback content.
- The AI stage only sees the 14 **AI-eligible** landmarks. Lost/submerged sites are deliberately excluded so a modern photo cannot be mapped to a vanished monument.

### AI flow

1. The browser sends a JPEG/PNG/WebP image to `POST /api/identify`.
2. The server validates and re-encodes the image (strips EXIF, max 1600 px).
3. **Stage 1:** Gemini receives the image and the 14 candidate landmarks with IDs, English/Arabic names, eras and status. It must return `{landmark_id, confidence, reason}`.
4. The server validates the returned ID and confidence.
5. **Stage 2:** Gemini receives only the curated facts for the matched landmark and writes a localised `summary`, `daily_life`, and `people_events`. If stage 2 fails, curated text is used instead.
6. The result is returned to the browser and rendered in the selected language.

The model name is configurable because Google rotates model IDs:

```dotenv
GEMINI_MODEL=gemini-3.5-flash-lite
```

If that model is unavailable in your account, set another vision-capable Gemini model.

---

## Project structure

```text
serapis/
├─ app/                     FastAPI application
│  ├─ main.py               routes, static site, validation
│  └─ ai.py                 Gemini two-stage service
├─ web/                     static frontend served at /
│  ├─ index.html
│  ├─ css/                  shared visual system + Serapis map styles
│  ├─ js/                   map, data, i18n, controller, procedural models
│  ├─ models/               16 supplied HTML models + procedural viewer
│  ├─ data/                 generated gold JSON for the browser
│  └─ assets/               favicon, sample photo, screenshots
├─ data/
│  ├─ raw/                  Alexandria Places JSONL source
│  ├─ curated/              editable landmarks + translations
│  └─ gold/                 validated JSON, CSV and stats
├─ scripts/                 build_dataset, build_i18n, presentation helpers
├─ tests/                   API and image-processing tests
├─ docs/                    architecture, data, API, deployment, tools
├─ dags/                    optional Airflow pipeline template
├─ sql/                     optional Databricks/Delta schema
├─ notebooks/               Gemini research + Databricks preparation notes
├─ presentation/            editable PowerPoint
├─ Dockerfile
├─ docker-compose.yml
├─ render.yaml
├─ requirements.txt
└─ README.md
```

The earlier `sample/` prototype is intentionally **not** part of this delivery.

---

## Dataset

The browser and the backend read the same generated file:

```text
web/data/landmarks.json
```

It is produced from the editable source:

```text
data/curated/landmarks.json
```

Rebuild everything:

```powershell
python scripts/build_dataset.py
python scripts/build_i18n.py
```

Validation and export rules:

- every landmark must have a real WGS84 coordinate;
- every era, person, event and pair reference must resolve;
- lost/submerged sites must not be AI-eligible;
- every landmark must have a model path;
- the site and the API must receive the same dataset.

Current gold counts:

```text
20 landmarks · 14 people · 22 events · 7 pairs · 14 AI candidates
```

More detail: [`docs/data.md`](docs/data.md).

---

## API

### `GET /api/health`

```json
{
  "status": "ok",
  "service": "serapis",
  "ai_enabled": false,
  "model": null,
  "counts": {
    "eras": 5,
    "landmarks": 20,
    "people": 14,
    "events": 22,
    "pairs": 7,
    "ai_candidates": 14
  }
}
```

### `GET /api/config`

Returns `ai_enabled`, `model`, `demo_available`, `max_upload_mb`, and the supported languages.

### `GET /api/landmarks`

Returns the full gold dataset.

### `POST /api/identify`

Multipart form:

| Field | Type | Notes |
| --- | --- | --- |
| `file` | JPEG/PNG/WebP | max 10 MB by default |
| `lang` | `en`, `ar`, `fr`, `de` | output language |

Example:

```bash
curl -X POST http://127.0.0.1:8000/api/identify \
  -F "file=@web/assets/samples/qaitbay.jpg" \
  -F "lang=en"
```

Successful response:

```json
{
  "matched": true,
  "landmark_id": "qaitbay",
  "confidence": 0.94,
  "reason": "The Mamluk walls and harbour setting match the Citadel of Qaitbay.",
  "analysis": {
    "summary": "…",
    "daily_life": "…",
    "people_events": "…"
  },
  "source": {
    "model": "gemini-3.5-flash-lite",
    "wikipedia": "https://en.wikipedia.org/wiki/Citadel_of_Qaitbay",
    "stage_two": true
  },
  "demo": false
}
```

No match:

```json
{
  "matched": false,
  "confidence": 0.31,
  "reason": "No confident match among the standing landmarks.",
  "analysis": null
}
```

Full reference: [`docs/api.md`](docs/api.md).

---

## Presentation

The editable PowerPoint is included:

```text
presentation/serapis.pptx
```

It contains 13 slides, the final screenshots, speaker notes and the dataset counts. The outline and rebuild command are in [`docs/presentation-outline.md`](docs/presentation-outline.md). Rebuild it with:

```powershell
python scripts/build_presentation.py
```

---

## Deploy publicly

The site needs a Python process for `/api/identify`; a static GitHub Pages deployment would lose the AI feature.

### Option A — Render (recommended)

1. Push the `serapis/` folder to a GitHub repository.
2. In Render choose **New → Blueprint** and select `render.yaml`.
3. Set `GEMINI_API_KEY` when Render asks for the secret.
4. Deploy. Render gives a URL such as `https://serapis-xxxx.onrender.com`.
5. Put that URL in the repository description and README after the first deploy.

`render.yaml` already sets the start command, health check and Python version. The free plan sleeps after inactivity, so the first request can be slow; use a paid instance for a live presentation if possible.

### Option B — Docker

```bash
docker build -t serapis .
docker run --rm -p 8000:8000 --env-file .env serapis
```

### Option C — any VPS

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Put Nginx/Caddy in front for TLS and set `SERAPIS_CORS_ORIGINS` only if the frontend is served from another origin.

### Public-link status

No public URL is included in this repository because no deployment account or domain was supplied. The deployment files are ready; after the Render/VPS step above, replace the placeholder with the real URL.

Detailed guide: [`docs/deployment.md`](docs/deployment.md).

---

## Databricks and Airflow (optional scale-out)

The delivered site does **not** execute Databricks workloads. The `dags/`, `sql/` and `notebooks/` folders show how the same curated data could be loaded and validated in a lakehouse:

- `sql/schema.sql` — Delta tables for eras, landmarks, people, events, pairs and AI candidates.
- `dags/serapis_pipeline.py` — Airflow template that runs the build/validation scripts.
- `notebooks/01_gemini_landmark_identification.ipynb` — the original Gemini/Wikipedia research notebook.
- `notebooks/02_data_preparation.py` — Databricks notebook source (guidance only).
- `docs/databricks.md` — cluster, catalog and job notes.

No cluster, job or notebook was run as part of this build.

---

## Tools used

| Layer | Tools |
| --- | --- |
| Data preparation | Python, Pandas, JSONL, Wikipedia/Wikidata, custom validation scripts |
| Frontend | HTML5, CSS3, JavaScript ES modules, Leaflet 1.9, Three.js |
| 3D | 16 supplied HTML reconstructions, 4 procedural Three.js models, iframe isolation |
| Backend | FastAPI, Uvicorn, Pydantic/FastAPI validation, Pillow, python-multipart |
| AI | Google Gemini via `google-genai`, two-stage vision + text flow |
| Testing | pytest, httpx/TestClient |
| Deployment | Docker, docker-compose, Render Blueprint, Procfile, GitHub Actions |
| Documentation | Markdown, Mermaid, editable PowerPoint (`python-pptx`) |
| Optional lakehouse | Databricks SQL/Delta, Airflow DAG templates (guidance only) |

A fuller explanation for the team is in [`docs/tools.md`](docs/tools.md).

---

## Security and privacy

- The Gemini key exists only in `.env` / server environment variables.
- Images are re-encoded and EXIF metadata is stripped before they reach Gemini.
- The API rate-limits identification requests per client.
- Uploads are limited to 10 MB and validated by Pillow.
- `.env` and local secrets are ignored by Git.
- **Revoke any key that was ever committed or shared in the prototype.**
- Google Gemini receives the uploaded image for identification. Serapis does not store uploaded images.

---

## Known limitations

- The 3D model map is the default view; the **Real map** button switches to Leaflet with Esri tiles.
- The map tiles, Google Fonts and most 3D pages need internet access.
- The supplied 3D pages are full-screen experiences; inside the drawer their HUD is hidden so the monument remains visible. The full-screen button opens the original UI with all modes.
- The 3D models are artistic reconstructions, not measured survey models. The 3D map is a stylised diorama: nearby sites are spaced slightly for legibility, while the Real map and the dataset keep exact WGS84 coordinates.
- Historical dates are approximate and differ between sources.
- The in-memory rate limiter is suitable for a demo; use Redis or edge rate limiting for multi-worker production.
- Gemini is probabilistic. The backend constrains it to the candidate list and exposes a confidence score, but results should be reviewed for academic use.

---

## Team

- **Khadija Mabrouk Mohammed Abo-Elmagd**
- **Esraa Ezzat Mahmoud**
- **Haneen Tarek Mahmoud Embaby**

Built for the DEPI final project.

## Credits

- Map tiles: Esri World Dark Gray, World Street Map and World Imagery; data © OpenStreetMap contributors and Esri partners.
- 3D reconstructions: supplied project HTML models, retained with their original credits; procedural models by the Serapis team.
- Photography sample: the project's Qaitbay photograph.
- AI: Google Gemini.
- Research data: Alexandria Places JSONL and Wikipedia/Wikidata.
- Built for the DEPI final project.

Code is released under the MIT license (see [`LICENSE`](LICENSE)); the supplied 3D models retain their original authorship and rights.
