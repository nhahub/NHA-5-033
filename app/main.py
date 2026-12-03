"""Serapis FastAPI application.

Run locally from the ``serapis`` folder:

    uvicorn app.main:app --reload

The app serves the static site and exposes a small API. The Gemini key lives
only in the server environment; it is never sent to the browser.
"""

from __future__ import annotations

import json
import logging
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from app.ai import AIRequestError, AIUnavailable, GeminiService, prepare_image

try:  # python-dotenv is optional at runtime
    from dotenv import load_dotenv
except Exception:  # pragma: no cover
    load_dotenv = None

ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = ROOT / "web"
DATA_FILE = WEB_DIR / "data" / "landmarks.json"
SAMPLE_FILE = WEB_DIR / "assets" / "samples" / "qaitbay.jpg"

if load_dotenv:
    load_dotenv(ROOT / ".env")

logging.basicConfig(
    level=os.getenv("SERAPIS_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("serapis")

MAX_UPLOAD_MB = max(1, int(os.getenv("MAX_UPLOAD_MB", "10")))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
LANGUAGES = ("en", "ar", "fr", "de")


def load_dataset() -> dict[str, Any]:
    if not DATA_FILE.exists():
        raise RuntimeError(
            f"Missing dataset: {DATA_FILE}. Run scripts/build_dataset.py first."
        )
    return json.loads(DATA_FILE.read_text(encoding="utf-8"))


DATASET = load_dataset()
AI = GeminiService()

app = FastAPI(
    title="Serapis API",
    description="Alexandria heritage map, 3D landmark reconstructions and Gemini identification.",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)

_origins = [o.strip() for o in os.getenv("SERAPIS_CORS_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )


class RateLimiter:
    """Small in-process limiter; enough for a demo deployment.

    For a multi-worker production deployment use Redis or the platform's edge
    rate limiting instead.
    """

    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit = limit
        self.window = window_seconds
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        if self.limit <= 0:
            return True
        now = time.monotonic()
        bucket = self.hits[key]
        while bucket and now - bucket[0] > self.window:
            bucket.popleft()
        if len(bucket) >= self.limit:
            return False
        bucket.append(now)
        if len(self.hits) > 5000:  # bound memory on a public endpoint
            for old_key in [k for k, v in self.hits.items() if not v][:1000]:
                self.hits.pop(old_key, None)
        return True


LIMITER = RateLimiter(
    limit=int(os.getenv("SERAPIS_RATE_LIMIT", "20")),
    window_seconds=int(os.getenv("SERAPIS_RATE_WINDOW", "600")),
)


def client_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def _normalise_lang(value: str | None) -> str:
    return value if value in LANGUAGES else "en"


def _counts() -> dict[str, int]:
    return {
        "eras": len(DATASET.get("eras", [])),
        "landmarks": len(DATASET.get("landmarks", [])),
        "people": len(DATASET.get("people", [])),
        "events": len(DATASET.get("events", [])),
        "pairs": len(DATASET.get("pairs", [])),
        "ai_candidates": sum(1 for lm in DATASET.get("landmarks", []) if lm.get("ai")),
    }


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "serapis",
        "ai_enabled": AI.available,
        "model": AI.model if AI.available else None,
        "counts": _counts(),
    }


@app.get("/api/config")
def config() -> dict[str, Any]:
    return {
        "ai_enabled": AI.available,
        "model": AI.model if AI.available else None,
        "demo_available": SAMPLE_FILE.exists(),
        "max_upload_mb": MAX_UPLOAD_MB,
        "languages": list(LANGUAGES),
    }


@app.get("/api/landmarks")
def landmarks() -> dict[str, Any]:
    return DATASET


@app.post("/api/identify")
async def identify(
    request: Request,
    file: UploadFile = File(...),
    lang: str = Form("en"),
):
    if not AI.available:
        raise HTTPException(
            status_code=503,
            detail="AI is not configured on this server. Set GEMINI_API_KEY and install google-genai.",
        )
    if not LIMITER.allow(client_key(request)):
        raise HTTPException(status_code=429, detail="Too many identification requests. Try again later.")

    language = _normalise_lang(lang)
    content_type = (file.content_type or "").lower()
    if content_type and content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG or WebP image.")

    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if not raw:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Image is larger than {MAX_UPLOAD_MB} MB.",
        )

    try:
        image_bytes = await run_in_threadpool(prepare_image, raw)
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(status_code=400, detail="The file is not a readable image.") from None

    try:
        result = await run_in_threadpool(AI.identify, image_bytes, language, DATASET)
    except AIUnavailable as exc:
        logger.warning("AI unavailable: %s", exc)
        raise HTTPException(status_code=503, detail=str(exc)) from None
    except AIRequestError as exc:
        logger.warning("Gemini request failed: %s", exc)
        raise HTTPException(status_code=502, detail="Gemini could not complete the request.") from None
    except Exception:
        logger.exception("Unexpected identification error")
        raise HTTPException(status_code=500, detail="Unexpected identification error.") from None

    logger.info(
        "identify client=%s lang=%s bytes=%s matched=%s confidence=%s",
        client_key(request),
        language,
        len(raw),
        result.get("matched"),
        result.get("confidence"),
    )
    return result


@app.get("/")
def index() -> Any:
    # StaticFiles below handles the real response; this route keeps a clear
    # fallback if the mount is changed.
    from fastapi.responses import FileResponse

    return FileResponse(WEB_DIR / "index.html")


app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=os.getenv("RELOAD", "0") == "1",
    )
