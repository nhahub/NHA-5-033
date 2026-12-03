# API reference

Base URL locally: `http://127.0.0.1:8000`

Interactive docs: `/api/docs`  
OpenAPI: `/api/openapi.json`

All API responses are JSON. API responses are sent with `Cache-Control: no-store`.

## 1. Health

```http
GET /api/health
```

```json
{
  "status": "ok",
  "service": "serapis",
  "ai_enabled": true,
  "model": "gemini-3.5-flash-lite",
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

`ai_enabled` is true only when `GEMINI_API_KEY` is set **and** `google-genai` imports successfully.

## 2. Config

```http
GET /api/config
```

```json
{
  "ai_enabled": false,
  "model": null,
  "demo_available": true,
  "max_upload_mb": 10,
  "languages": ["en", "ar", "fr", "de"]
}
```

The frontend uses this to display the AI state without ever seeing a key.

## 3. Landmarks

```http
GET /api/landmarks
```

Returns the full gold dataset: `eras`, `landmarks`, `people`, `events`, `pairs`, `meta`.

## 4. Identify

```http
POST /api/identify
Content-Type: multipart/form-data
```

| Field | Required | Description |
| --- | --- | --- |
| `file` | yes | JPEG, PNG or WebP, max `MAX_UPLOAD_MB` (default 10) |
| `lang` | no | `en`, `ar`, `fr`, `de`; default `en` |

### Success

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

### No confident match

```json
{
  "matched": false,
  "confidence": 0.31,
  "reason": "No confident match among the standing landmarks.",
  "analysis": null
}
```

The confidence threshold is `SERAPIS_MIN_CONFIDENCE` (default `0.42`).

### Errors

| Status | Meaning |
| --- | --- |
| 400 | empty or unreadable image |
| 413 | upload exceeds the size limit |
| 415 | unsupported content type |
| 429 | too many requests from this client |
| 502 | Gemini could not complete the request |
| 503 | AI is not configured or SDK unavailable |
| 500 | unexpected server error |

## 5. Rate limiting

Defaults:

```dotenv
SERAPIS_RATE_LIMIT=20
SERAPIS_RATE_WINDOW=600
```

The key is the forwarded client IP. This is an in-process demo limiter; for multiple workers use Redis or the hosting provider's edge limiter.

## 6. Image handling

1. Check `Content-Type` against JPEG/PNG/WebP.
2. Reject empty or oversized bodies.
3. Open with Pillow, apply EXIF orientation, resize to max 1600 px.
4. Re-encode as JPEG quality 88.
5. Send the clean JPEG to Gemini.

The original upload and the re-encoded bytes are not persisted.

## 7. Environment

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
MAX_UPLOAD_MB=10
SERAPIS_MIN_CONFIDENCE=0.42
SERAPIS_RATE_LIMIT=20
SERAPIS_RATE_WINDOW=600
SERAPIS_CORS_ORIGINS=
SERAPIS_LOG_LEVEL=INFO
```

## 8. Curl examples

Health:

```bash
curl http://127.0.0.1:8000/api/health
```

Identify:

```bash
curl -X POST http://127.0.0.1:8000/api/identify \
  -F "file=@web/assets/samples/qaitbay.jpg" \
  -F "lang=ar"
```

## 9. Tests

```bash
pytest
```

The tests cover health/config/static files, dataset counts, the no-key 503 path, JSON extraction and image re-encoding.
