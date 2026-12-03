from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import Bar, BarResult
from tide_business.modules.market.schemas import QuotePacket, QuoteSnapshot
from tide_business.modules.market.tick_schemas import TickResult
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


class QuoteWorker(MarketWorker):
    def __init__(self):
        super().__init__()
        self.owners = {}
        self.tick_owners = {}
        self.packet = QuotePacket(
            items=[
                QuoteSnapshot(
                    symbol="SHFE.cu2701", updated_at=datetime.now(UTC), last_price=81000
                )
            ],
            pending=[],
            errors={},
        )

    def subscribe(self, owner, symbols):
        if "missing" in symbols:
            raise BusinessError("INSTRUMENT_NOT_FOUND", "未知合约。", 404)
        self.owners[owner] = symbols

    def unsubscribe(self, owner):
        self.owners.pop(owner, None)

    def read_quotes(self, symbols):
        return self.packet.model_copy(
            update={"items": [q for q in self.packet.items if q.symbol in symbols]}
        )

    def subscribe_bars(self, owner, symbol, period):
        self.owners[owner] = [symbol]

    def unsubscribe_bars(self, owner):
        self.owners.pop(owner, None)

    def read_bars(self, symbol, period, limit, before=None):
        return BarResult(symbol=symbol, period=period, items=[], status="ready")

    def subscribe_ticks(self, owner, symbol):
        self.tick_owners[owner] = symbol

    def unsubscribe_ticks(self, owner):
        self.tick_owners.pop(owner, None)

    def read_ticks(self, symbol, limit):
        return TickResult(symbol=symbol, status="ready")


@pytest.fixture
def market_api(tmp_path):
    settings = Settings()
    access = LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        worker = QuoteWorker()
        app.state.runtime.data_connection.worker = worker
        yield client, worker, access, settings.origin


def login(client, access, origin):
    assert (
        client.post(
            "/api/v1/session",
            json={"token": access.issue_bootstrap()},
            headers={"Origin": origin},
        ).status_code
        == 204
    )


def test_stream_requires_both_session_and_local_origin(market_api):
    client, _, access, origin = market_api
    with (
        pytest.raises(WebSocketDisconnect) as denied,
        client.websocket_connect(
            origin.replace("http:", "ws:") + "/api/v1/market/stream",
            headers={"Origin": origin},
        ),
    ):
        pytest.fail("Unauthenticated websocket accepted")
    assert denied.value.code == 1008
    login(client, access, origin)
    with (
        pytest.raises(WebSocketDisconnect),
        client.websocket_connect(
            origin.replace("http:", "ws:") + "/api/v1/market/stream",
            headers={"Origin": "https://other.example"},
        ),
    ):
        pytest.fail("Cross-origin websocket accepted")


def test_snapshot_delta_replace_and_release(market_api):
    client, worker, access, origin = market_api
    login(client, access, origin)
    with client.websocket_connect(
        origin.replace("http:", "ws:") + "/api/v1/market/stream",
        headers={"Origin": origin},
    ) as ws:
        ws.send_json({"type": "subscribe", "request_id": 1, "symbols": ["SHFE.cu2701"]})
        assert ws.receive_json() == {
            "type": "ack",
            "request_id": 1,
            "sequence": 1,
            "symbols": ["SHFE.cu2701"],
        }
        assert ws.receive_json()["type"] == "snapshot"
        worker.packet = worker.packet.model_copy(
            update={
                "items": [
                    worker.packet.items[0].model_copy(update={"last_price": 81010})
                ]
            }
        )
        delta = ws.receive_json()
        assert delta["type"] == "delta"
        assert delta["sequence"] == 3
        assert delta["items"][0]["last_price"] == 81010
        ws.send_json({"type": "subscribe", "request_id": 2, "symbols": []})
        assert ws.receive_json()["type"] == "ack"
        empty = ws.receive_json()
        assert empty["type"] == "snapshot" and empty["items"] == []
        ws.send_json({"type": "subscribe", "request_id": 2, "symbols": []})
        assert ws.receive_json()["code"] == "INVALID_REQUEST"
    assert not worker.owners


def test_http_snapshot_does_not_leak_consumer(market_api):
    client, worker, access, origin = market_api
    login(client, access, origin)
    response = client.get("/api/v1/market/quotes", params={"symbols": "SHFE.cu2701"})
    assert response.json()["items"][0]["last_price"] == 81000
    assert not worker.owners
    assert (
        client.get("/api/v1/market/quotes", params={"symbols": "missing"}).status_code
        == 404
    )


def test_bar_stream_and_http_validate_period_and_release_owners(market_api):
    client, worker, access, origin = market_api
    login(client, access, origin)
    with client.websocket_connect(
        origin.replace("http:", "ws:") + "/api/v1/market/stream",
        headers={"Origin": origin},
    ) as ws:
        ws.send_json(
            {
                "type": "subscribe_bars",
                "request_id": 1,
                "symbol": "SHFE.cu2701",
                "period": "1mo",
            }
        )
        assert ws.receive_json()["type"] == "ack"
        result = ws.receive_json()
        assert result["type"] == "bars_snapshot"
        assert result["status"] == "ready"
        assert result["period"] == "1mo"
    assert not worker.owners

    assert (
        client.get(
            "/api/v1/history/bars", params={"symbol": "SHFE.cu2701", "period": "30days"}
        ).status_code
        == 422
    )
    assert (
        client.get(
            "/api/v1/history/bars",
            params={"symbol": "SHFE.cu2701", "before": "2026-12-01T00:00:00"},
        ).status_code
        == 422
    )
    assert (
        client.get("/api/v1/history/bars", params={"symbol": "SHFE.cu2701"}).json()[
            "status"
        ]
        == "ready"
    )
    assert not worker.owners


def test_comparison_api_reuses_bar_windows_and_validates_limits(
    market_api, monkeypatch
):
    client, worker, access, origin = market_api
    login(client, access, origin)

    def read(symbol, period, limit, before=None):
        return BarResult(
            symbol=symbol,
            period=period,
            status="ready",
            items=[
                Bar(
                    time=datetime(2026, 11, 20, tzinfo=UTC) + timedelta(days=index),
                    time_ns=str(index),
                    open=100,
                    high=101,
                    low=99,
                    close=100 + index,
                    volume=10,
                    open_interest=100,
                )
                for index in range(2)
            ],
        )

    monkeypatch.setattr(worker, "read_bars", read)
    response = client.post(
        "/api/v1/analytics/comparisons",
        json={"symbols": ["SHFE.cu2701"], "period": "1d", "count": 20},
        headers={"Origin": origin},
    )
    assert response.status_code == 200, response.text
    assert response.json()["rows"][0]["statistics"]["change_percent"] == 1
    assert not worker.owners
    for symbols in (["A", "A"], [f"A{i}" for i in range(17)], []):
        assert (
            client.post(
                "/api/v1/analytics/comparisons",
                json={"symbols": symbols},
                headers={"Origin": origin},
            ).status_code
            == 422
        )


def test_indicator_catalog_query_and_validation(market_api):
    client, worker, access, origin = market_api
    login(client, access, origin)
    catalog = client.get("/api/v1/analytics/indicators").json()
    assert catalog["version"] == "tide-indicators-v1"
    assert {item["name"] for item in catalog["items"]} == {
        "MA",
        "BOLL",
        "MACD",
        "RSI",
        "VOLUME",
        "OPEN_INTEREST",
    }
    query = {
        "symbol": "SHFE.cu2701",
        "period": "1mo",
        "indicators": [{"id": "ma", "name": "MA", "period": 5}],
    }
    result = client.post(
        "/api/v1/analytics/indicators/query", json=query, headers={"Origin": origin}
    )
    assert result.status_code == 200, result.text
    assert result.json()["input_count"] == 0
    assert result.json()["series"][0]["points"] == []
    assert not worker.owners
    invalid = client.post(
        "/api/v1/analytics/indicators/query",
        json={**query, "before": "2026-11-01T00:00:00"},
        headers={"Origin": origin},
    )
    assert invalid.status_code == 422


def test_tick_http_stream_switch_and_release(market_api):
    client, worker, access, origin = market_api
    login(client, access, origin)
    assert (
        client.get(
            "/api/v1/market/ticks", params={"symbol": "SHFE.cu2701", "limit": 50}
        ).json()["status"]
        == "ready"
    )
    assert not worker.tick_owners
    assert (
        client.get(
            "/api/v1/market/ticks", params={"symbol": "SHFE.cu2701", "limit": 201}
        ).status_code
        == 422
    )
    with client.websocket_connect(
        origin.replace("http:", "ws:") + "/api/v1/market/stream",
        headers={"Origin": origin},
    ) as socket:
        socket.send_json(
            {"type": "subscribe_ticks", "request_id": 1, "symbol": "SHFE.cu2701"}
        )
        assert socket.receive_json()["type"] == "ack"
        assert socket.receive_json()["type"] == "ticks_snapshot"
        assert worker.tick_owners
        socket.send_json(
            {
                "type": "subscribe_bars",
                "request_id": 2,
                "symbol": "SHFE.cu2701",
                "period": "1d",
            }
        )
        assert socket.receive_json()["type"] == "ack"
        assert socket.receive_json()["type"] == "bars_snapshot"
        assert not worker.tick_owners
    assert not worker.tick_owners
