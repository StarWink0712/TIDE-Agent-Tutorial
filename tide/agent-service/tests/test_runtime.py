import json

import pytest
from fastapi.testclient import TestClient
from filelock import Timeout

from tide_agent.app import create_app
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings


def test_private_status_and_runtime_cleanup(tmp_path):
    paths = AgentPaths.resolve(tmp_path)
    app = create_app(paths)
    with TestClient(app, base_url="http://127.0.0.1:8766") as client:
        control = json.loads(paths.control_file.read_text())
        auth = {"Authorization": f"Bearer {control['token']}"}
        assert client.get("/healthz").json() == {"status": "alive"}
        assert client.get("/api/v1/status").status_code == 401
        assert client.get("/openapi.json").status_code == 401
        response = client.get("/api/v1/status", headers=auth)
        assert response.status_code == 200
        assert response.json()["framework_version"] == "0.7.44"
        assert response.json()["conversation_api"] is True
        assert control["token"] not in response.text
        assert (
            client.get(
                "/api/v1/status", headers={**auth, "Origin": "http://127.0.0.1:8765"}
            ).status_code
            == 403
        )
        assert (
            client.get("/healthz", headers={"Host": "external.example"}).status_code
            == 403
        )
    assert not paths.control_file.exists()
    assert paths.database.exists()
    assert not (tmp_path / "business.db").exists()


async def test_second_worker_cannot_open_the_same_database(tmp_path):
    paths = AgentPaths.resolve(tmp_path)
    async with AgentRuntime(paths, Settings()).open() as first:
        with pytest.raises(Timeout):
            async with AgentRuntime(paths, Settings()).open():
                pytest.fail("The second runtime acquired an existing worker lock")
        control = json.loads(paths.control_file.read_text())
        assert control["token"] == first.token
