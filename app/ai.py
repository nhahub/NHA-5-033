"""Gemini-backed landmark identification for Serapis.

The public site never sees the API key. This module runs only on the server and
implements the two-stage flow used by the UI:

1. identify which *standing* Alexandria landmark appears in the photo;
2. write a short, localized story / daily-life / people-and-events response
   grounded in the curated dataset.

The model name is configurable through ``GEMINI_MODEL`` because Google rotates
model IDs. The code is deliberately defensive: a failed second stage still
returns the identified landmark with curated fallback text.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
from typing import Any

logger = logging.getLogger("serapis.ai")

LANGUAGES = {
    "en": "English",
    "ar": "Modern Standard Arabic",
    "fr": "French",
    "de": "German",
}

DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
MIN_CONFIDENCE = float(os.getenv("SERAPIS_MIN_CONFIDENCE", "0.42"))


class AIUnavailable(RuntimeError):
    """Raised when no key or SDK is available."""


class AIRequestError(RuntimeError):
    """Raised when Gemini rejects a request."""


def _clean_json(text: str | None) -> str:
    value = (text or "").strip()
    value = re.sub(r"^```(?:json)?\s*", "", value, flags=re.I)
    value = re.sub(r"\s*```$", "", value)
    start = value.find("{")
    end = value.rfind("}")
    if start != -1 and end != -1 and end > start:
        return value[start : end + 1]
    return value


def extract_json(text: str | None) -> dict[str, Any]:
    """Parse a JSON object from a model response, tolerating code fences."""
    cleaned = _clean_json(text)
    try:
        value = json.loads(cleaned)
    except json.JSONDecodeError:
        # Last-resort repair for a trailing comma before a closing brace.
        value = json.loads(re.sub(r",\s*([}\]])", r"\1", cleaned))
    if not isinstance(value, dict):
        raise ValueError("Gemini returned JSON that is not an object")
    return value


def _normalise_id(raw: Any, candidates: list[dict[str, Any]]) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip().strip('"').strip("'")
    if not text or text.lower() in {"unknown", "none", "null", "n/a"}:
        return None
    by_id = {c["id"].lower(): c["id"] for c in candidates}
    if text.lower() in by_id:
        return by_id[text.lower()]
    lowered = text.lower()
    for candidate in candidates:
        names = [str(v).lower() for v in candidate.get("name", {}).values() if v]
        if any(name and (name in lowered or lowered in name) for name in names):
            return candidate["id"]
    return None


def prepare_image(data: bytes) -> bytes:
    """Validate, orient, resize and re-encode an upload as a clean JPEG."""
    from PIL import Image, ImageOps

    Image.MAX_IMAGE_PIXELS = 40_000_000
    with Image.open(io.BytesIO(data)) as image:
        image = ImageOps.exif_transpose(image)
        image.thumbnail((1600, 1600))
        if image.mode not in ("RGB", "L"):
            image = image.convert("RGB")
        out = io.BytesIO()
        image.convert("RGB").save(out, format="JPEG", quality=88, optimize=True)
        return out.getvalue()


class GeminiService:
    def __init__(self, api_key: str | None = None, model: str | None = None) -> None:
        self.api_key = (api_key if api_key is not None else os.getenv("GEMINI_API_KEY", "")).strip()
        self.model = (model or os.getenv("GEMINI_MODEL") or DEFAULT_MODEL).strip()
        self._client = None
        self._sdk = None

    @property
    def available(self) -> bool:
        if not self.api_key:
            return False
        try:
            import google.genai  # noqa: F401
        except Exception:
            return False
        return True

    def _get_client(self):
        if not self.api_key:
            raise AIUnavailable("GEMINI_API_KEY is not configured")
        if self._client is not None:
            return self._client
        try:
            from google import genai
        except Exception as exc:  # pragma: no cover - depends on install
            raise AIUnavailable("google-genai is not installed") from exc
        self._client = genai.Client(api_key=self.api_key)
        self._sdk = genai
        return self._client

    def _generate(self, contents: list[Any], temperature: float = 0.1) -> str:
        client = self._get_client()
        try:
            from google.genai import types
        except Exception as exc:  # pragma: no cover
            raise AIUnavailable("google-genai types are unavailable") from exc

        config = types.GenerateContentConfig(
            temperature=temperature,
            response_mime_type="application/json",
        )
        try:
            response = client.models.generate_content(
                model=self.model,
                contents=contents,
                config=config,
            )
        except Exception as exc:  # pragma: no cover - live API
            message = str(exc)
            raise AIRequestError(f"Gemini request failed: {message[:300]}") from exc
        text = getattr(response, "text", None)
        if not text:
            raise AIRequestError("Gemini returned an empty response")
        return text

    def _stage_one(
        self,
        image_bytes: bytes,
        lang: str,
        candidates: list[dict[str, Any]],
    ) -> tuple[str | None, float, str]:
        from google.genai import types

        language = LANGUAGES.get(lang, "English")
        rows = []
        for candidate in candidates:
            names = candidate.get("name", {})
            rows.append(
                "- {id} | {en} | {ar} | {era} | {status}".format(
                    id=candidate["id"],
                    en=names.get("en", ""),
                    ar=names.get("ar", ""),
                    era=candidate.get("era", ""),
                    status=candidate.get("status", ""),
                )
            )
        prompt = (
            "You are an expert historian of Alexandria, Egypt. Identify which ONE "
            "of the candidate landmarks appears in the photograph.\n\n"
            "Candidates (id | English name | Arabic name | era | status):\n"
            + "\n".join(rows)
            + "\n\nRules:\n"
            "- Choose only an id from the list. Do not invent a landmark.\n"
            "- The photo may be a detail, a different angle, or an old/postcard view.\n"
            "- If the photo does not clearly show one candidate, return null.\n"
            f"- Write the reason in {language}.\n"
            "- Return ONLY a JSON object with these exact keys:\n"
            '  {"landmark_id": "candidate-id-or-null", "confidence": 0.0, "reason": "short explanation"}\n'
            "- confidence is a number from 0 to 1.\n"
        )
        image = types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg")
        text = self._generate([image, prompt], temperature=0.05)
        payload = extract_json(text)
        candidate_id = _normalise_id(payload.get("landmark_id") or payload.get("id"), candidates)
        try:
            confidence = float(payload.get("confidence", 0))
        except (TypeError, ValueError):
            confidence = 0.0
        confidence = max(0.0, min(1.0, confidence))
        reason = str(payload.get("reason") or "").strip()
        return candidate_id, confidence, reason

    def _stage_two(
        self,
        landmark: dict[str, Any],
        era: dict[str, Any] | None,
        people: list[dict[str, Any]],
        events: list[dict[str, Any]],
        lang: str,
    ) -> dict[str, str]:
        language = LANGUAGES.get(lang, "English")
        name = landmark.get("name", {}).get(lang) or landmark.get("name", {}).get("en") or landmark["id"]
        builder = landmark.get("builder", {}).get(lang) or landmark.get("builder", {}).get("en") or ""
        story = landmark.get("story", {}).get(lang) or landmark.get("story", {}).get("en") or ""
        era_name = (era or {}).get("name", {}).get(lang) or (era or {}).get("name", {}).get("en") or ""
        era_life = (era or {}).get("life", {}).get(lang) or (era or {}).get("life", {}).get("en") or ""
        people_names = [
            (p.get("name", {}).get(lang) or p.get("name", {}).get("en") or p.get("id", ""))
            for p in people
        ]
        event_names = [
            (
                f"{e.get('year', '')} — "
                + (e.get("title", {}).get(lang) or e.get("title", {}).get("en") or e.get("id", ""))
            )
            for e in events
        ]
        facts = (
            f"Landmark: {name}\n"
            f"Era: {era_name}\n"
            f"Built by: {builder}\n"
            f"Period: {landmark.get('from')} to {landmark.get('to')}\n"
            f"Status: {landmark.get('status')}\n"
            f"Curated story: {story}\n"
            f"Daily life in this era: {era_life}\n"
            f"People: {', '.join(people_names) or 'none recorded'}\n"
            f"Events: {'; '.join(event_names) or 'none recorded'}\n"
        )
        prompt = (
            "You are a museum educator for the Serapis Alexandria heritage project. "
            f"Using ONLY the facts below, write a concise response in {language}.\n"
            "Do not invent dates, names, or architectural details. If a fact is missing, "
            "say that it is not recorded instead of guessing.\n\n"
            f"{facts}\n"
            "Return ONLY a JSON object with these exact keys:\n"
            '{"summary": "2-3 sentences about the landmark", '
            '"daily_life": "2-3 sentences about daily life in this era", '
            '"people_events": "2-3 sentences naming the connected people and events"}\n'
        )
        text = self._generate([prompt], temperature=0.35)
        payload = extract_json(text)
        result = {}
        for key in ("summary", "daily_life", "people_events"):
            value = str(payload.get(key) or "").strip()
            result[key] = value
        if not result["summary"]:
            raise ValueError("Gemini returned an empty summary")
        return result

    def identify(
        self,
        image_bytes: bytes,
        lang: str,
        dataset: dict[str, Any],
    ) -> dict[str, Any]:
        """Run both stages and return a JSON-ready result.

        Raises ``AIUnavailable`` when the key/SDK is absent and
        ``AIRequestError`` for upstream failures.
        """
        if not self.available:
            raise AIUnavailable("Gemini is not configured")
        lang = lang if lang in LANGUAGES else "en"
        candidates = [lm for lm in dataset.get("landmarks", []) if lm.get("ai")]
        if not candidates:
            raise AIRequestError("No AI-eligible landmarks are available")

        candidate_id, confidence, reason = self._stage_one(image_bytes, lang, candidates)
        threshold = float(os.getenv("SERAPIS_MIN_CONFIDENCE", str(MIN_CONFIDENCE)))
        if not candidate_id or confidence < threshold:
            return {
                "matched": False,
                "confidence": confidence,
                "reason": reason or "No confident match among the standing landmarks.",
                "analysis": None,
            }

        landmark = next((lm for lm in candidates if lm["id"] == candidate_id), None)
        if landmark is None:
            return {
                "matched": False,
                "confidence": confidence,
                "reason": reason or "The model returned an unknown landmark.",
                "analysis": None,
            }

        era = next((e for e in dataset.get("eras", []) if e["id"] == landmark.get("era")), None)
        people = [
            p
            for p in dataset.get("people", [])
            if p.get("id") in set(landmark.get("people") or [])
        ]
        events = [
            e
            for e in dataset.get("events", [])
            if e.get("id") in set(landmark.get("events") or [])
        ]

        try:
            analysis = self._stage_two(landmark, era, people, events, lang)
            stage_two_ok = True
        except Exception as exc:  # keep the identification useful if stage two fails
            logger.warning("Stage two failed for %s: %s", candidate_id, type(exc).__name__)
            analysis = {
                "summary": landmark.get("story", {}).get(lang)
                or landmark.get("story", {}).get("en", ""),
                "daily_life": (era or {}).get("life", {}).get(lang)
                or (era or {}).get("life", {}).get("en", ""),
                "people_events": ", ".join(
                    (p.get("name", {}).get(lang) or p.get("name", {}).get("en") or "")
                    for p in people
                ),
            }
            stage_two_ok = False

        wiki = (landmark.get("wiki") or {}).get(lang) or (landmark.get("wiki") or {}).get("en")
        return {
            "matched": True,
            "landmark_id": candidate_id,
            "confidence": round(confidence, 4),
            "reason": reason,
            "analysis": analysis,
            "source": {
                "model": self.model,
                "wikipedia": wiki,
                "stage_two": stage_two_ok,
            },
            "demo": False,
        }


def service_from_env() -> GeminiService:
    return GeminiService()
