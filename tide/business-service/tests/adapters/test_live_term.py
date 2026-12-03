import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from tests.adapters.test_term import catalog
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.data_connection.schemas import ConnectionSnapshot
from tide_business.modules.market.schemas import (
    QuoteFailure,
    QuotePacket,
    QuoteSnapshot,
)
from tide_business.modules.research import live_term
from tide_business.modules.research.live_term import live_term_rows, query_live_term
from tide_business.modules.research.live_term_schemas import LiveTermQuery
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def worker():
    result = MarketWorker()
    result._catalog = catalog()
    result._snapshot = ConnectionSnapshot(
        status="connected", updated_at=datetime.now(UTC)
    )
    return result


def test_capture_keeps_one_local_observation_and_original_quote_times():
    market = worker()
    first = datetime.now(UTC) - timedelta(seconds=1)
    second = first - timedelta(seconds=1)
    market._quotes = {
        "SHFE.cu2701": QuoteSnapshot(
            symbol="SHFE.cu2701", last_price=81000, updated_at=first
        ),
        "SHFE.cu2702": QuoteSnapshot(
            symbol="SHFE.cu2702", last_price=81100, updated_at=second
        ),
    }
    packet, observed = market.capture_quotes(list(market._quotes))
    assert observed >= first > second
    assert [quote.updated_at for quote in packet.items] == [first, second]
    market._quotes.clear()
    assert len(packet.items) == 2
    assert packet.items[0].last_price == 81000


def test_freshness_preserves_zero_and_negative_prices_and_excludes_old_or_future_updates():
    observed = datetime.now(UTC)
    instruments = sorted(catalog().items, key=lambda item: item.symbol)
    packet = QuotePacket(
        items=[
            QuoteSnapshot(
                symbol=item.symbol,
                last_price=price,
                updated_at=observed - timedelta(seconds=age),
            )
            for item, price, age in zip(
                instruments,
                [0, -1, 10, 11, None, 12],
                [0, -5, 30, 31, 0, -6],
                strict=True,
            )
        ],
        pending=[],
        errors={},
    )
    rows = live_term_rows(instruments, packet, observed)
    assert [row.state for row in rows] == [
        "ready",
        "ready",
        "ready",
        "stale",
        "missing",
        "future",
    ]
    assert [row.price for row in rows[:2]] == [0, -1]
    assert rows[3].price == 11
    assert rows[3].quote_at == observed - timedelta(seconds=31)


def test_waiting_and_subscription_errors_are_explicit_and_consumers_are_released(
    monkeypatch,
):
    market = worker()
    market._quotes["SHFE.cu2701"] = QuoteSnapshot(
        symbol="SHFE.cu2701", updated_at=datetime.now(UTC), last_price=81000
    )
    market._quote_errors["SHFE.cu2702"] = QuoteFailure(
        code="FORBIDDEN", message="不可读取。"
    )
    clock = iter([0, 3])
    monkeypatch.setattr(
        live_term, "time", SimpleNamespace(monotonic=lambda: next(clock))
    )
    result = asyncio.run(
        query_live_term(market, LiveTermQuery(product="SHFE.cu", basis="last"))
    )
    assert result.observation == "local-latest-quotes"
    assert [row.state for row in result.rows] == [
        "ready",
        "error",
        "waiting",
        "waiting",
        "waiting",
        "waiting",
    ]
    assert result.rows[1].error_code == "FORBIDDEN"
    assert not market._subscriptions


def test_cancel_and_reconnect_do_not_leak_consumers_or_mix_catalogs(monkeypatch):
    market = worker()

    async def cancel():
        task = asyncio.create_task(
            query_live_term(market, LiveTermQuery(product="SHFE.cu", basis="last"))
        )
        await asyncio.sleep(0)
        assert market._subscriptions
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert not market._subscriptions

    asyncio.run(cancel())
    original = market.capture_quotes

    def reconnect(symbols):
        packet, captured = original(symbols)
        market._catalog = market._catalog.model_copy(
            update={"catalog_version": "changed"}
        )
        return packet.model_copy(update={"pending": []}), captured

    monkeypatch.setattr(market, "capture_quotes", reconnect)
    with pytest.raises(BusinessError, match="已更新"):
        asyncio.run(
            query_live_term(market, LiveTermQuery(product="SHFE.cu", basis="last"))
        )
    assert not market._subscriptions


def test_latest_term_api_has_no_historical_time_parameter(tmp_path):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        client.headers["Origin"] = settings.origin
        query = {"product": "SHFE.cu", "basis": "last"}
        assert (
            client.post("/api/v1/research/term-structure", json=query).status_code
            == 401
        )
        client.post("/api/v1/session", json={"token": access.issue_bootstrap()})
        market = worker()
        market._quotes = {
            item.symbol: QuoteSnapshot(
                symbol=item.symbol, last_price=81000, updated_at=datetime.now(UTC)
            )
            for item in market._catalog.items
        }
        app.state.runtime.data_connection.worker = market
        response = client.post("/api/v1/research/term-structure", json=query)
        assert response.status_code == 200, response.text
        assert response.json()["observation"] == "local-latest-quotes"
        assert response.json()["max_quote_age_seconds"] == 30
        assert len(response.json()["rows"]) == 6
        assert not market._subscriptions
        for field in ("at", "day"):
            assert (
                client.post(
                    "/api/v1/research/term-structure",
                    json={**query, field: "2026-11-30"},
                ).status_code
                == 422
            )
