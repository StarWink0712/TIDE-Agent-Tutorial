from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tide_business.app import create_app
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


@pytest.fixture
def local_app(tmp_path: Path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("<html>TIDE</html>")
    paths = AppPaths.resolve(tmp_path / "data")
    access = LocalAccess()
    settings = Settings()
    app = create_app(settings, paths, access, web)
    return app, paths, access, settings


def authenticate(client: TestClient, access: LocalAccess, origin: str) -> None:
    response = client.post(
        "/api/v1/session",
        json={"token": access.issue_bootstrap()},
        headers={"Origin": origin},
    )
    assert response.status_code == 204
    assert "HttpOnly" in response.headers["set-cookie"]


def test_readiness_session_and_restart(local_app):
    app, paths, access, settings = local_app
    with TestClient(app, base_url=settings.origin) as client:
        assert client.get("/healthz").json() == {"status": "alive"}
        assert client.get("/api/v1/system/status").status_code == 401
        authenticate(client, access, settings.origin)
        status = client.get("/api/v1/system/status")
        assert status.json()["schema_revision"] == "0003"
        assert status.json()["status"] == "ready"
        assert paths.control_file.exists()
    assert not paths.control_file.exists()
    assert paths.database.exists()
    with TestClient(app, base_url=settings.origin) as client:
        authenticate(client, access, settings.origin)
        assert client.get("/api/v1/system/status").json()["schema_revision"] == "0003"


def test_bootstrap_is_one_time_and_launcher_is_private(local_app):
    app, _, access, settings = local_app
    with TestClient(app, base_url=settings.origin) as client:
        token = access.issue_bootstrap()
        headers = {"Origin": settings.origin}
        assert (
            client.post(
                "/api/v1/session", json={"token": token}, headers=headers
            ).status_code
            == 204
        )
        assert (
            client.post(
                "/api/v1/session", json={"token": token}, headers=headers
            ).status_code
            == 401
        )
        assert client.post("/api/v1/session/launch", headers=headers).status_code == 401
        launch = client.post(
            "/api/v1/session/launch", headers={"X-Tide-Launcher": access.launcher_token}
        )
        assert launch.status_code == 200


def test_host_origin_and_validation(local_app):
    app, _, access, settings = local_app
    with TestClient(app, base_url=settings.origin) as client:
        assert (
            client.get("/healthz", headers={"Host": "attacker.example"}).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/session", headers={"Origin": "https://example.com"}
            ).status_code
            == 403
        )
        invalid = client.post(
            "/api/v1/session",
            json={"token": "private-value"},
            headers={"Origin": settings.origin},
        )
        assert invalid.status_code == 422
        assert "private-value" not in invalid.text
        authenticate(client, access, settings.origin)
        schema = client.get("/openapi.json").json()
        failure = schema["paths"]["/api/v1/session"]["post"]["responses"]["422"]
        assert failure["content"]["application/json"]["schema"]["$ref"].endswith(
            "ApiErrorResponse"
        )


def test_spa_routes_do_not_swallow_api_or_assets(local_app):
    app, _, access, settings = local_app
    with TestClient(app, base_url=settings.origin) as client:
        authenticate(client, access, settings.origin)
        for path in ("/", "/settings", "/market/SHFE.cu2701"):
            assert client.get(path).text == "<html>TIDE</html>"
        assert client.get("/api/v1/missing").status_code == 404
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/private.txt").status_code == 404
