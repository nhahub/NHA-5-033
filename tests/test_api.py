"""Contract tests for the Serapis API and dataset."""

from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.ai import extract_json, prepare_image
from app.main import AI, app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)


def test_health_counts(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    payload = res.json()
    assert payload["status"] == "ok"
    assert payload["counts"]["landmarks"] == 20
    assert payload["counts"]["people"] == 14
    assert payload["counts"]["events"] == 22
    assert payload["counts"]["pairs"] == 7
    assert payload["counts"]["eras"] == 5


def test_config_shape(client: TestClient) -> None:
    res = client.get("/api/config")
    assert res.status_code == 200
    payload = res.json()
    assert set(payload) >= {"ai_enabled", "model", "demo_available", "max_upload_mb", "languages"}
    assert payload["languages"] == ["en", "ar", "fr", "de"]


def test_dataset_endpoint(client: TestClient) -> None:
    res = client.get("/api/landmarks")
    assert res.status_code == 200
    payload = res.json()
    ids = {lm["id"] for lm in payload["landmarks"]}
    assert {"pharos", "qaitbay", "serapeum", "new-library"} <= ids
    assert all(lm.get("lat") and lm.get("lon") for lm in payload["landmarks"])
    assert sum(1 for lm in payload["landmarks"] if lm.get("ai")) == 14


def test_home_and_static(client: TestClient) -> None:
    home = client.get("/")
    assert home.status_code == 200
    assert "Serapis" in home.text
    assert "js/app.js" in home.text
    assert client.get("/js/app.js").status_code == 200
    assert client.get("/data/landmarks.json").status_code == 200
    assert client.get("/assets/favicon.svg").status_code == 200
    assert client.get("/favicon.ico").status_code == 200


def test_all_model_pages_are_served(client: TestClient) -> None:
    data = client.get("/api/landmarks").json()
    html_models = [lm for lm in data["landmarks"] if lm["modelType"] == "html"]
    assert len(html_models) == 16
    for lm in html_models:
        res = client.get("/" + lm["model"])
        assert res.status_code == 200, lm["id"]
        assert "html" in res.headers["content-type"]
    procedural = client.get("/models/procedural.html?kind=heptastadion&lang=en")
    assert procedural.status_code == 200
    world = client.get("/js/world.js")
    assert world.status_code == 200
    # Dataset status values are lower-case; the 3D map must match them or
    # submerged monuments render as ordinary land sites.
    assert 'lm.status === "submerged"' in world.text
    assert 'lm.status === "Submerged"' not in world.text


def test_localisation_and_harbour_coordinates(client: TestClient) -> None:
    data = client.get("/data/landmarks.json").json()
    land = {lm["id"]: lm for lm in data["landmarks"]}

    # The Eastern Harbour is water in the real-map view. Keep both submerged
    # monuments inside its water footprint rather than on the adjacent shore.
    for landmark_id in ("sunken-city", "cleopatra-palace"):
        lm = land[landmark_id]
        assert lm["status"] == "submerged"
        assert 29.887 < lm["lon"] < 29.907, landmark_id
        assert 31.202 < lm["lat"] < 31.216, landmark_id
    assert land["heptastadion"]["lat"] < land["sunken-city"]["lat"]

    import json
    from pathlib import Path

    strings = json.loads(
        (Path(__file__).resolve().parents[1] / "data" / "curated" / "i18n.json").read_text(
            encoding="utf-8"
        )
    )
    for lang in ("en", "ar", "fr", "de"):
        for key, value in strings[lang].items():
            assert "\ufffd" not in value, f"{lang}.{key}"
            assert "?" not in value, f"{lang}.{key}"


def test_identify_without_key_is_503(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(AI, "api_key", "")
    res = client.post(
        "/api/identify",
        files={"file": ("photo.jpg", b"not-an-image", "image/jpeg")},
        data={"lang": "en"},
    )
    assert res.status_code == 503


def test_extract_json_tolerates_fences() -> None:
    assert extract_json('```json\n{"landmark_id": "qaitbay"}\n```')["landmark_id"] == "qaitbay"
    assert extract_json('prefix {"confidence": 0.8} suffix')["confidence"] == 0.8


def test_prepare_image_reencodes_and_resizes() -> None:
    source = Image.new("RGB", (2400, 1200), (20, 40, 60))
    buffer = io.BytesIO()
    source.save(buffer, format="PNG")
    result = prepare_image(buffer.getvalue())
    with Image.open(io.BytesIO(result)) as image:
        assert image.format == "JPEG"
        assert max(image.size) <= 1600
