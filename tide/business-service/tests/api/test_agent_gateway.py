import httpx
from fastapi.testclient import TestClient

from tide_business.app import create_app
from tide_business.runtime.agent_worker import AgentWorker
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def test_agent_forwarding_keeps_cookie_private_and_streams_events(
    tmp_path, monkeypatch
):
    requests = []

    async def started(worker):
        worker.token = "internal-test-token"

    monkeypatch.setattr(AgentWorker, "start", started)
    monkeypatch.setattr(AgentWorker, "ready", property(lambda self: True))

    def handle(request):
        requests.append(request)
        if request.url.path.endswith("/events"):
            return httpx.Response(
                200,
                content='data: {"type":"completed"}\n\n',
                headers={"content-type": "text/event-stream"},
            )
        return httpx.Response(200, json={"status": "ready"})

    client_type = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: client_type(transport=httpx.MockTransport(handle), **kwargs),
    )
    access = LocalAccess()
    settings = Settings()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        assert client.get("/api/v1/agent/status").status_code == 401
        client.post(
            "/api/v1/session",
            json={"token": access.issue_bootstrap()},
            headers={"Origin": settings.origin},
        )
        assert client.get("/api/v1/agent/status").json()["status"] == "ready"
        stream = client.get("/api/v1/agent/tasks/task-1/events?after=2")
        assert "completed" in stream.text
        assert str(requests[-1].url).endswith("after=2")
        assert requests[-1].headers["Authorization"] == "Bearer internal-test-token"
        assert "cookie" not in requests[-1].headers
        assert "origin" not in requests[-1].headers
        assert client.get("/api/v1/agent/session/launch").status_code == 404
        assert client.get("/api/v1/agent/tools").status_code == 200
        assert (
            client.put(
                "/api/v1/agent/tools",
                json={"revision": 0},
                headers={"Origin": settings.origin},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/agent/conversations/c1/files",
                json={"name": "note.md", "data": "a" * 1_000_100},
                headers={"Origin": settings.origin},
            ).status_code
            == 200
        )
        assert len(requests[-1].content) > 1_000_000
        assert (
            client.get(
                "/api/v1/agent/conversations/c1/files/content?name=note.md"
            ).status_code
            == 200
        )
        assert requests[-1].url.params["name"] == "note.md"
        assert client.get("/api/v1/agent/queue").status_code == 200
        for path in ("/api/v1/agent/queue", "/api/v1/agent/conversations/c1/queue"):
            assert (
                client.post(
                    path, json={}, headers={"Origin": settings.origin}
                ).status_code
                == 200
            )


def test_agent_credential_only_allows_selected_business_reads(tmp_path, monkeypatch):
    async def started(worker):
        worker.token = "read-only-token"

    monkeypatch.setattr(AgentWorker, "start", started)
    monkeypatch.setattr(AgentWorker, "ready", property(lambda self: True))
    settings = Settings()
    app = create_app(settings, AppPaths.resolve(tmp_path), LocalAccess())
    with TestClient(app, base_url=settings.origin) as client:
        headers = {"Authorization": "Bearer read-only-token"}
        response = client.get("/api/v1/instruments", headers=headers)
        assert response.status_code != 401
        assert client.get("/api/v1/agent/models", headers=headers).status_code == 401
        assert client.get("/api/v1/data/connection", headers=headers).status_code == 401
        assert (
            client.get(
                "/api/v1/instruments", headers={**headers, "Origin": settings.origin}
            ).status_code
            == 401
        )
        assert client.post("/api/v1/data/connect", headers=headers).status_code == 403
        for path in (
            "analytics/indicators/query",
            "analytics/comparisons",
            "analytics/spreads",
            "research/query",
            "research/term-structure",
            "history/range",
        ):
            # Invalid body reaches schema validation instead of being rejected by auth.
            assert (
                client.post(f"/api/v1/{path}", json={}, headers=headers).status_code
                == 422
            )
            assert (
                client.post(
                    f"/api/v1/{path}",
                    json={},
                    headers={"Authorization": "Bearer wrong"},
                ).status_code
                == 403
            )
        assert (
            client.put("/api/v1/workspace", json={}, headers=headers).status_code == 403
        )
        assert (
            client.get(
                "/api/v1/instruments", headers={"Authorization": "Bearer wrong"}
            ).status_code
            == 401
        )
