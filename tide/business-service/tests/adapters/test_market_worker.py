import asyncio
import threading
import time
from datetime import UTC, datetime

import pytest

from tide_business.adapters.tqsdk.research import research_from_records
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import BarWindow
from tide_business.modules.instruments.schemas import Catalog, Instrument
from tide_business.modules.instruments.service import (
    require_instrument,
    search_instruments,
)
from tide_business.modules.market.schemas import QuoteSnapshot
from tide_business.modules.market.tick_schemas import TickWindow
from tide_business.modules.research.schemas import RankingQuery


def catalog() -> Catalog:
    return Catalog(
        items=(
            Instrument(
                symbol="SHFE.cu2701",
                name="沪铜",
                exchange_id="SHFE",
                product_id="cu",
                instrument_class="FUTURE",
            ),
        ),
        updated_at=datetime.now(UTC),
        catalog_version="test-catalog",
    )


class FakeClient:
    def __init__(self, username: str, password: str):
        self.owner = threading.get_ident()
        self.loop = asyncio.new_event_loop()
        self.closed = False
        self.subscriptions = []
        self.quote = QuoteSnapshot(symbol="SHFE.cu2701")
        self.bar_keys = []
        self.tick_symbols = []

    def start_catalog(self):
        async def load():
            return catalog()

        return self.loop.create_task(load())

    def poll(self):
        assert threading.get_ident() == self.owner
        self.loop.run_until_complete(asyncio.sleep(0.005))

    def start_quotes(self, symbols):
        assert threading.get_ident() == self.owner
        self.subscriptions.append(symbols)

        async def subscribe():
            return None

        return self.loop.create_task(subscribe())

    def changed_quotes(self):
        assert threading.get_ident() == self.owner
        return {self.quote.symbol: self.quote}

    def start_bars(self, key):
        assert threading.get_ident() == self.owner
        self.bar_keys.append(key)

        async def ready():
            return None

        return self.loop.create_task(ready())

    def changed_bars(self):
        assert threading.get_ident() == self.owner
        return {
            key: BarWindow(
                items=(),
                source_time=None,
                received_at=datetime.now(UTC),
                earlier_available=False,
            )
            for key in self.bar_keys
        }

    def start_ticks(self, symbol):
        assert threading.get_ident() == self.owner
        self.tick_symbols.append(symbol)

        async def ready():
            return None

        return self.loop.create_task(ready())

    def changed_ticks(self):
        assert threading.get_ident() == self.owner
        return {
            symbol: TickWindow(
                items=(), source_time=None, received_at=datetime.now(UTC)
            )
            for symbol in self.tick_symbols
        }

    def close(self):
        assert threading.get_ident() == self.owner
        self.loop.close()
        self.closed = True


def wait_phase(worker: MarketWorker, phase: str):
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline:
        if worker.snapshot().status == phase:
            return
        time.sleep(0.005)
    pytest.fail(f"Worker did not enter {phase}")


def test_worker_owns_sdk_thread_and_releases_it():
    clients = []

    def factory(username, password):
        client = FakeClient(username, password)
        clients.append(client)
        return client

    worker = MarketWorker(factory)
    with pytest.raises(BusinessError, match="尚未就绪"):
        worker.catalog()
    worker.start("test-account", "test-password")
    try:
        wait_phase(worker, "connected")
        assert worker.catalog().items[0].symbol == "SHFE.cu2701"
        assert clients[0].owner != threading.get_ident()
        with pytest.raises(BusinessError, match="先断开"):
            worker.start("other", "other")
    finally:
        worker.stop()
    assert clients[0].closed
    assert worker.snapshot().status == "disconnected"
    with pytest.raises(BusinessError):
        worker.catalog()


def test_worker_does_not_expose_upstream_error_details():
    def factory(username, password):
        raise RuntimeError("private-password-from-upstream")

    worker = MarketWorker(factory)
    worker.start("test-account", "test-password")
    wait_phase(worker, "failed")
    assert "private-password" not in worker.snapshot().model_dump_json()
    worker.stop()


def test_catalog_search_and_version():
    source = catalog()
    result = search_instruments(
        source, "铜", "SHFE", "FUTURE", 0, 10, source.catalog_version
    )
    assert result.total == 1
    assert require_instrument(source, "SHFE.cu2701") == result.items[0]
    with pytest.raises(BusinessError, match="已更新"):
        search_instruments(source, "", None, None, 0, 10, "old-catalog")
    with pytest.raises(BusinessError, match="未找到"):
        require_instrument(source, "missing")


def test_quote_consumers_share_sdk_subscription_and_missing_data_stays_pending():
    clients = []

    def factory(username, password):
        client = FakeClient(username, password)
        clients.append(client)
        return client

    worker = MarketWorker(factory)
    worker.start("test", "test")
    try:
        wait_phase(worker, "connected")
        worker.subscribe("table", ["SHFE.cu2701"])
        worker.subscribe("chart", ["SHFE.cu2701"])
        worker.subscribe_bars("day", "SHFE.cu2701", "1d")
        worker.subscribe_bars("month", "SHFE.cu2701", "1mo")
        worker.subscribe_ticks("ticks-a", "SHFE.cu2701")
        worker.subscribe_ticks("ticks-b", "SHFE.cu2701")
        deadline = time.monotonic() + 2
        while not worker.read_quotes(["SHFE.cu2701"]).items:
            assert time.monotonic() < deadline
            time.sleep(0.005)
        assert worker.read_quotes(["SHFE.cu2701"]).pending == ["SHFE.cu2701"]
        clients[0].quote = QuoteSnapshot(
            symbol="SHFE.cu2701", updated_at=datetime.now(UTC), last_price=81000
        )
        while worker.read_quotes(["SHFE.cu2701"]).pending:
            assert time.monotonic() < deadline
            time.sleep(0.005)
        worker.unsubscribe("table")
        worker.subscribe("another-table", ["SHFE.cu2701"])
        assert clients[0].subscriptions == [("SHFE.cu2701",)]
        assert len(clients[0].bar_keys) == 1
        assert clients[0].tick_symbols == ["SHFE.cu2701"]
        assert worker.read_ticks("SHFE.cu2701", 20).status == "ready"
        worker.unsubscribe_ticks("ticks-a")
        assert worker.read_bars("SHFE.cu2701", "1mo", 300).status == "ready"
        assert worker.read_quotes(["SHFE.cu2701"]).items[0].last_price == 81000
        with pytest.raises(BusinessError, match="未知合约"):
            worker.subscribe("chart", ["missing"])
        with pytest.raises(BusinessError, match="256"):
            worker.subscribe("chart", [f"symbol-{index}" for index in range(257)])
    finally:
        worker.stop()


def test_cancelled_sdk_catalog_task_is_reported_as_failed():
    class CancelledClient(FakeClient):
        def start_catalog(self):
            task = super().start_catalog()
            task.cancel()
            return task

    worker = MarketWorker(CancelledClient)
    worker.start("test", "test")
    wait_phase(worker, "failed")
    worker.stop()


def test_daily_research_stays_in_sdk_thread_and_quotes_continue():
    class ResearchClient(FakeClient):
        def start_research(self, query):
            assert threading.get_ident() == self.owner

            async def read():
                await asyncio.sleep(0.02)
                return research_from_records(query, [])

            return self.loop.create_task(read())

    worker = MarketWorker(ResearchClient)
    worker.start("test", "test")
    try:
        wait_phase(worker, "connected")
        worker.subscribe("table", ["SHFE.cu2701"])
        query = RankingQuery(
            kind="ranking",
            symbol="SHFE.cu2701",
            day=datetime.now().date(),
            metric="long",
        )
        assert (
            worker.query_research(query).result(timeout=2).availability == "no-coverage"
        )
        assert worker.read_quotes([query.symbol]).items
        with pytest.raises(BusinessError, match="未找到"):
            worker.query_research(query.model_copy(update={"symbol": "missing"}))
    finally:
        worker.stop()
