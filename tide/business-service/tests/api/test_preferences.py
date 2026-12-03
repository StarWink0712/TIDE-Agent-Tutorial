import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import pytest
from alembic import command
from fastapi.testclient import TestClient

from tide_business.adapters.storage import Storage, migration_config
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.preferences.schemas import WorkspaceWrite
from tide_business.modules.preferences.service import read_workspace, write_workspace
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def document():
    value = json.loads(
        (Path(__file__).parents[1] / "fixtures/workspace-v1.json").read_text()
    )
    value["sections"]["display"]["theme"] = "light"
    return value


def test_display_theme_round_trip_and_legacy_default(client):
    value = document()
    del value["sections"]["display"]["theme"]
    saved = client.put(
        "/api/v1/preferences/workspace",
        json={"expected_revision": 0, "document": value},
    )
    assert saved.status_code == 200
    assert saved.json()["document"]["sections"]["display"]["theme"] == "light"
    value["sections"]["display"]["theme"] = "dark"
    saved = client.put(
        "/api/v1/preferences/workspace",
        json={"expected_revision": 1, "document": value},
    )
    assert saved.status_code == 200
    assert client.get("/api/v1/preferences/workspace").json()["document"] == value
    value["sections"]["display"]["theme"] = "invalid"
    assert (
        client.put(
            "/api/v1/preferences/workspace",
            json={"expected_revision": 2, "document": value},
        ).status_code
        == 422
    )
    assert client.get("/api/v1/preferences/workspace").json()["revision"] == 2


def test_workspace_layout_defaults_and_round_trip(client):
    value = document()
    expected = value["sections"]["display"].pop("layout")
    saved = client.put(
        "/api/v1/preferences/workspace",
        json={"expected_revision": 0, "document": value},
    )
    assert saved.status_code == 200
    assert saved.json()["document"]["sections"]["display"]["layout"] == expected
    value["sections"]["display"]["layout"] = {
        **expected,
        "watchlistWidth": 220,
        "researchWidth": 320,
        "conversationWidth": 210,
        "contentWidth": 60,
        "watchlistOpen": False,
        "orderBookOpen": False,
        "conversationOpen": False,
        "rankingsOpen": True,
    }
    assert (
        client.put(
            "/api/v1/preferences/workspace",
            json={"expected_revision": 1, "document": value},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/preferences/workspace").json()["document"] == value


@pytest.mark.parametrize(
    "key,invalid",
    [
        ("watchlistWidth", 159),
        ("researchWidth", 481),
        ("conversationWidth", "240"),
        ("contentWidth", None),
        ("watchlistOpen", 1),
        ("rankingsOpen", "true"),
    ],
)
def test_rejects_invalid_workspace_layout(client, key, invalid):
    value = document()
    value["sections"]["display"]["layout"][key] = invalid
    assert (
        client.put(
            "/api/v1/preferences/workspace",
            json={"expected_revision": 0, "document": value},
        ).status_code
        == 422
    )
    assert client.get("/api/v1/preferences/workspace").json()["revision"] == 0


@pytest.fixture
def client(tmp_path):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        client.headers["Origin"] = settings.origin
        assert (
            client.post(
                "/api/v1/session", json={"token": access.issue_bootstrap()}
            ).status_code
            == 204
        )
        yield client


def test_workspace_round_trip_and_stale_write_conflict(client):
    assert client.get("/api/v1/preferences/workspace").json()["document"] is None
    payload = {
        "expected_revision": 0,
        "document": document(),
        "migration_source": "browser_v1",
    }
    saved = client.put("/api/v1/preferences/workspace", json=payload)
    assert saved.status_code == 200, saved.text
    assert saved.json()["revision"] == 1
    assert saved.json()["document"] == payload["document"]
    assert saved.json()["migration_source"] == "browser_v1"
    assert client.put("/api/v1/preferences/workspace", json=payload).status_code == 409
    assert client.get("/api/v1/preferences/workspace").json()["revision"] == 1


@pytest.mark.parametrize(
    "defect", ["secret", "group", "layout", "indicator", "annotation"]
)
def test_rejects_invalid_or_sensitive_fields_without_changing_config(client, defect):
    value = document()
    if defect == "secret":
        value["sections"]["apiKey"] = "private-value-not-to-echo"
    elif defect == "group":
        value["sections"]["market"]["groups"][0]["symbols"] = ["unknown-member"]
    elif defect == "layout":
        value["sections"]["chart"]["layout"]["count"] = 4
    elif defect == "indicator":
        value["sections"]["chart"]["settings"]["params"]["macdFast"] = 40
    else:
        value["sections"]["chart"]["annotations"][0]["anchors"] = []
    result = client.put(
        "/api/v1/preferences/workspace",
        json={"expected_revision": 0, "document": value},
    )
    assert result.status_code == 422
    assert "private-value" not in result.text
    assert client.get("/api/v1/preferences/workspace").json()["revision"] == 0


def test_parallel_writers_cannot_both_commit_the_same_revision(tmp_path):
    storage = Storage(tmp_path / "business.db")
    storage.initialize()
    ready = Barrier(2)

    def save():
        request = WorkspaceWrite.model_validate(
            {"expected_revision": 0, "document": document()}
        )
        ready.wait()
        try:
            return write_workspace(storage, request).revision
        except BusinessError as error:
            return error.code

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: save(), range(2)))
        assert set(results) == {1, "CONFIG_CONFLICT"}
        assert read_workspace(storage).revision == 1
    finally:
        storage.close()


def test_older_workspace_without_filter_presets_remains_readable(client):
    value = document()
    del value["sections"]["market"]["filterPresets"]
    result = client.put(
        "/api/v1/preferences/workspace",
        json={"expected_revision": 0, "document": value},
    )
    assert result.status_code == 200, result.text
    assert result.json()["document"]["sections"]["market"]["filterPresets"] == []


@pytest.mark.parametrize(
    "defect",
    ["negative-volume", "sort", "duplicate-id", "duplicate-name", "extra", "null"],
)
def test_filter_preset_contract_rejects_invalid_conditions(client, defect):
    value = document()
    presets = value["sections"]["market"]["filterPresets"]
    if defect == "negative-volume":
        presets[0]["filters"]["smart"]["minVolume"] = -1
    elif defect == "sort":
        presets[0]["filters"]["sortKey"] = "secret"
    elif defect == "duplicate-id":
        presets.append({**presets[0], "name": "另一个"})
    elif defect == "duplicate-name":
        presets.append({**presets[0], "id": "another"})
    elif defect == "extra":
        presets[0]["filters"]["apiKey"] = "private-filter-value"
    else:
        value["sections"]["market"]["filterPresets"] = None
    response = client.put(
        "/api/v1/preferences/workspace",
        json={"expected_revision": 0, "document": value},
    )
    assert response.status_code == 422
    assert "private-filter-value" not in response.text
    assert client.get("/api/v1/preferences/workspace").json()["revision"] == 0


def test_upgrade_creates_backup_and_restart_preserves_workspace(tmp_path):
    storage = Storage(tmp_path / "business.db")
    config = migration_config()
    with storage.engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "0001")
    storage.initialize()
    assert storage.revision == "0003"
    assert len(list((tmp_path / "backups").glob("*.db"))) == 1
    write_workspace(
        storage,
        WorkspaceWrite.model_validate({"expected_revision": 0, "document": document()}),
    )
    storage.close()
    reopened = Storage(tmp_path / "business.db")
    try:
        reopened.initialize()
        assert (
            read_workspace(reopened).document.model_dump(mode="json", by_alias=True)
            == document()
        )
        assert len(list((tmp_path / "backups").glob("*.db"))) == 1
    finally:
        reopened.close()
