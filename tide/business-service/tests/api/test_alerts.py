import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Barrier

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import event, update
from sqlalchemy.exc import OperationalError
from starlette.websockets import WebSocketDisconnect

from tide_business.adapters.storage import Storage, migration_config
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.alerts.runner import AlertRunner
from tide_business.modules.alerts.service import (
    commit_trigger,
    mark_read,
    read_events,
    restore_rules,
)
from tide_business.modules.data_connection.schemas import ConnectionSnapshot
from tide_business.modules.instruments.schemas import Catalog, Instrument
from tide_business.modules.market.schemas import QuotePacket, QuoteSnapshot
from tide_business.modules.preferences.models import WorkspaceRow
from tide_business.modules.preferences.schemas import AlertRule, WorkspaceWrite
from tide_business.modules.preferences.service import read_workspace, write_workspace
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def rule():
    return AlertRule(
        id="r1",
        activation_id="a1",
        name="铜价",
        symbol="SHFE.cu2701",
        operator="gte",
        threshold=81000,
        expires_at=datetime.now(UTC) + timedelta(days=1),
        enabled=True,
    )


def save(storage, rules):
    value = json.loads(
        (Path(__file__).parents[1] / "fixtures/workspace-v1.json").read_text()
    )
    value["sections"]["alerts"]["rules"] = [
        item.model_dump(mode="json", by_alias=True) for item in rules
    ]
    return write_workspace(
        storage,
        WorkspaceWrite.model_validate(
            {"expected_revision": read_workspace(storage).revision, "document": value}
        ),
    )


@pytest.fixture
def storage(tmp_path):
    value = Storage(tmp_path / "business.db")
    value.initialize()
    yield value
    value.close()


def quote(price=81010, age=0):
    return QuoteSnapshot(
        symbol="SHFE.cu2701",
        last_price=price,
        updated_at=datetime.now(UTC) - timedelta(seconds=age),
    )


def test_once_per_activation_in_parallel_and_restart_preserves_read_history(storage):
    current = rule()
    save(storage, [current])
    ready = Barrier(2)
    sample = quote()

    def fire():
        ready.wait()
        return commit_trigger(storage, current, sample)

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(fire) for _ in range(2)]
        records = [future.result() for future in futures]
    assert sum(record is not None for record in records) == 1
    events = read_events(storage).items
    assert len(events) == 1
    assert read_workspace(storage).revision == 1
    mark_read(storage, [events[0].event_id])
    storage.close()
    reopened = Storage(storage.database)
    try:
        reopened.initialize()
        assert read_events(reopened).items[0].read
        assert restore_rules(reopened)[1] == {(current.id, current.activation_id)}
        assert commit_trigger(reopened, current, quote()) is None
    finally:
        reopened.close()


def test_configuration_change_wins_over_old_candidate_and_activation_is_immutable(
    storage,
):
    current = rule()
    save(storage, [current])
    with pytest.raises(BusinessError, match="启用标识"):
        save(storage, [current.model_copy(update={"threshold": 82000})])
    assert read_workspace(storage).revision == 1
    paused = current.model_copy(update={"activation_id": "a2", "enabled": False})
    save(storage, [paused])
    assert commit_trigger(storage, current, quote()) is None
    assert read_events(storage).items == []
    rearmed = current.model_copy(update={"activation_id": "a3"})
    save(storage, [rearmed])
    assert commit_trigger(storage, rearmed, quote()) is not None
    save(storage, [])
    assert len(read_events(storage).items) == 1


@pytest.mark.parametrize(
    "make_sample",
    [
        lambda: quote(age=31),
        lambda: quote(age=-6),
        lambda: QuoteSnapshot(symbol="SHFE.cu2701"),
        lambda: quote(price=80000),
    ],
)
def test_stale_future_missing_and_unmatched_quotes_do_not_fire(storage, make_sample):
    current = rule()
    save(storage, [current])
    assert commit_trigger(storage, current, make_sample()) is None
    assert read_events(storage).items == []


def test_runner_receives_quote_updates_and_recovers_consumed_activation(storage):
    class Worker(MarketWorker):
        def __init__(self):
            super().__init__()
            self.sample = quote(age=60)
            self.owners = {}
            self.connected = ConnectionSnapshot(
                status="connected", updated_at=datetime.now(UTC)
            )

        def snapshot(self):
            return self.connected

        def catalog(self):
            return Catalog(
                catalog_version="v1",
                updated_at=datetime.now(UTC),
                items=(
                    Instrument(
                        symbol="SHFE.cu2701",
                        name="铜",
                        exchange_id="SHFE",
                        product_id="cu",
                        instrument_class="FUTURE",
                        price_tick=10,
                    ),
                ),
            )

        def subscribe(self, owner, symbols):
            self.owners[owner] = symbols

        def unsubscribe(self, owner):
            self.owners.pop(owner, None)

        def read_quotes(self, symbols):
            return QuotePacket(
                items=[self.sample] if self.sample.symbol in symbols else [],
                pending=[],
                errors={},
            )

    current = rule()
    save(storage, [current])
    worker = Worker()

    async def run():
        async def wait_status(runner, status):
            async with asyncio.timeout(3):
                while (
                    not runner.snapshot.rules
                    or runner.snapshot.rules[0].status != status
                ):
                    await asyncio.sleep(0.01)

        runner = AlertRunner(storage, worker)
        try:
            await wait_status(runner, "interrupted")
            assert not runner.snapshot.events
            worker.sample = quote()
            worker._notify()
            await wait_status(runner, "triggered")
            assert len(runner.snapshot.events) == 1
        finally:
            await runner.close()
        assert not worker.owners
        restored = AlertRunner(storage, worker)
        try:
            await wait_status(restored, "triggered")
            assert len(restored.snapshot.events) == 1
        finally:
            await restored.close()

    asyncio.run(run())


def test_events_api_session_stream_and_read_receipt(tmp_path):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(
                settings.origin.replace("http:", "ws:") + "/api/v1/alerts/stream",
                headers={"Origin": settings.origin},
            ):
                pytest.fail("Unauthenticated stream accepted")
        client.headers["Origin"] = settings.origin
        client.post("/api/v1/session", json={"token": access.issue_bootstrap()})
        storage = app.state.runtime.storage
        current = rule()
        save(storage, [current])
        commit_trigger(storage, current, quote())
        app.state.runtime.alerts.changed(config=True)
        response = client.get("/api/v1/alerts/events")
        event = response.json()["items"][0]
        assert event["rule"]["activation_id"] == "a1"
        assert response.json()["next_before"] is None
        assert (
            client.post(
                "/api/v1/alerts/read", json={"event_ids": [event["event_id"]]}
            ).status_code
            == 204
        )
        assert client.get("/api/v1/alerts/events").json()["items"][0]["read"]
        assert (
            client.post("/api/v1/alerts/read", json={"event_ids": []}).status_code
            == 422
        )
        with client.websocket_connect(
            settings.origin.replace("http:", "ws:") + "/api/v1/alerts/stream",
            headers={"Origin": settings.origin},
        ) as socket:
            snapshot = socket.receive_json()
            assert snapshot["sequence"] == 1
            assert snapshot["type"] == "snapshot"
            assert snapshot["events"][0]["rule"]["activation_id"] == "a1"


def test_failed_event_insert_rolls_back_activation(storage):
    current = rule()
    save(storage, [current])

    def fail_insert(connection, cursor, statement, parameters, context, many):
        if statement.startswith("INSERT INTO alert_events"):
            raise OperationalError(
                statement, parameters, RuntimeError("test write failure")
            )

    event.listen(storage.engine, "before_cursor_execute", fail_insert)
    try:
        with pytest.raises(OperationalError):
            commit_trigger(storage, current, quote())
    finally:
        event.remove(storage.engine, "before_cursor_execute", fail_insert)
    assert restore_rules(storage)[1] == set()
    assert not read_events(storage).items
    assert commit_trigger(storage, current, quote()) is not None


def test_upgrade_from_workspace_schema_preserves_rules_and_creates_backup(tmp_path):
    storage = Storage(tmp_path / "business.db")
    config = migration_config()
    value = json.loads(
        (Path(__file__).parents[1] / "fixtures/workspace-v1.json").read_text()
    )
    current = rule()
    value["sections"]["alerts"]["rules"] = [
        current.model_dump(mode="json", by_alias=True)
    ]
    with storage.engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "0002")
        connection.execute(
            update(WorkspaceRow)
            .where(WorkspaceRow.id == 1)
            .values(document_json=json.dumps(value), revision=8)
        )
    try:
        storage.initialize()
        rules, consumed = restore_rules(storage)
        assert rules == [current] and not consumed
        assert read_workspace(storage).revision == 8
        assert len(list((tmp_path / "backups").glob("*.db"))) == 1
        assert storage.revision == "0003"
    finally:
        storage.close()
