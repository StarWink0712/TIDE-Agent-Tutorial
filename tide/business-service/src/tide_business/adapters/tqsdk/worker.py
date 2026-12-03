"""Own one SDK session and publish immutable connection/catalog snapshots."""

# 学习入口：第 02、03 章。调用链最终到达行情适配层，而不是由 Agent 直接操作 TqApi。
# SDK 会话由专用线程持有并轮询更新；API 读取受锁保护的快照、提交订阅需求。
# 页面和 Agent 共用这条数据通道，避免每个工具各登录一次、各开一套行情会话。

import asyncio
import logging
from collections.abc import Callable
from concurrent.futures import Future
from datetime import UTC, datetime
from threading import Event, Lock, Thread
from typing import Protocol

from tide_business.adapters.tqsdk.client import TqClient
from tide_business.adapters.tqsdk.research_queue import ResearchQueue
from tide_business.adapters.tqsdk.windows import WindowRegistry
from tide_business.errors import BusinessError
from tide_business.modules.data_connection.schemas import ConnectionSnapshot
from tide_business.modules.history.schemas import (
    PERIOD_SECONDS,
    BarResult,
    BarWindow,
    Period,
    WindowKey,
)
from tide_business.modules.history.service import select_bars
from tide_business.modules.instruments.schemas import Catalog
from tide_business.modules.market.schemas import (
    QuoteFailure,
    QuotePacket,
    QuoteSnapshot,
)
from tide_business.modules.market.tick_schemas import TickResult, TickWindow
from tide_business.modules.research.schemas import ResearchQuery, ResearchResult

logger = logging.getLogger(__name__)


class MarketClient(Protocol):
    def start_catalog(self) -> asyncio.Task[Catalog]: ...
    def start_quotes(self, symbols: tuple[str, ...]) -> asyncio.Task[None]: ...
    def changed_quotes(self) -> dict[str, QuoteSnapshot]: ...
    def start_bars(self, key: WindowKey) -> asyncio.Task[None]: ...
    def changed_bars(self) -> dict[WindowKey, BarWindow]: ...
    def start_ticks(self, symbol: str) -> asyncio.Task[None]: ...
    def changed_ticks(self) -> dict[str, TickWindow]: ...
    def start_research(self, query: ResearchQuery) -> asyncio.Task[ResearchResult]: ...
    def poll(self) -> None: ...
    def close(self) -> None: ...


class MarketWorker:
    def __init__(self, factory: Callable[[str, str], MarketClient] = TqClient) -> None:
        self._factory = factory
        self._lock = Lock()
        self._stop = Event()
        self._thread: Thread | None = None
        self._snapshot = ConnectionSnapshot()
        self._catalog: Catalog | None = None
        self._subscriptions: dict[str, tuple[str, ...]] = {}
        self._requested: set[str] = set()
        self._quotes: dict[str, QuoteSnapshot] = {}
        self._quote_errors: dict[str, QuoteFailure] = {}
        self._windows: WindowRegistry[WindowKey, BarWindow] = WindowRegistry()
        self._ticks: WindowRegistry[str, TickWindow] = WindowRegistry(
            limit=16, label="Tick", limit_code="TICK_LIMIT"
        )
        self._research = ResearchQueue()
        self._listeners: set[Callable[[], None]] = set()

    def subscribe_ticks(self, owner: str, symbol: str) -> None:
        with self._lock:
            if self._snapshot.status != "connected" or self._catalog is None:
                raise BusinessError("DATA_NOT_READY", "行情服务尚未就绪。")
            item = next(
                (item for item in self._catalog.items if item.symbol == symbol), None
            )
            if item is None:
                raise BusinessError("INSTRUMENT_NOT_FOUND", "未找到合约。", 404)
            if item.instrument_class != "FUTURE":
                raise BusinessError(
                    "UNSUPPORTED_INSTRUMENT", "Tick 查询只支持实际月份合约。", 422
                )
            self._ticks.subscribe(owner, symbol)

    def unsubscribe_ticks(self, owner: str) -> None:
        self._ticks.unsubscribe(owner)

    def read_ticks(self, symbol: str, limit: int) -> TickResult:
        with self._lock:
            if self._snapshot.status != "connected":
                raise BusinessError("DISCONNECTED", "行情服务已断开。")
            window = self._ticks.read(symbol)
        if window is None:
            return TickResult(symbol=symbol, status="waiting")
        items = window.items[-limit:]
        return TickResult(
            symbol=symbol,
            status="ready",
            items=items,
            source_time=window.source_time,
            received_at=window.received_at,
            partial=any(
                item.price is None
                or item.cumulative_volume is None
                or item.open_interest is None
                for item in items
            ),
        )

    def add_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        with self._lock:
            self._listeners.add(listener)

        def remove() -> None:
            with self._lock:
                self._listeners.discard(listener)

        return remove

    def _notify(self) -> None:
        with self._lock:
            listeners = tuple(self._listeners)
        for listener in listeners:
            listener()

    def query_research(self, query: ResearchQuery) -> Future[ResearchResult]:
        with self._lock:
            if self._catalog is None or self._snapshot.status != "connected":
                raise BusinessError("DATA_NOT_READY", "数据服务尚未就绪。")
            instrument = next(
                (item for item in self._catalog.items if item.symbol == query.symbol),
                None,
            )
            if instrument is None:
                raise BusinessError("INSTRUMENT_NOT_FOUND", "未找到合约。", 404)
            if instrument.instrument_class != "FUTURE":
                raise BusinessError(
                    "UNSUPPORTED_INSTRUMENT", "此查询只支持实际月份合约。", 422
                )
            return self._research.submit(query)

    def subscribe_bars(self, owner: str, symbol: str, period: Period) -> None:
        with self._lock:
            if self._snapshot.status != "connected" or self._catalog is None:
                raise BusinessError("DATA_NOT_READY", "行情服务尚未就绪。")
            if not any(item.symbol == symbol for item in self._catalog.items):
                raise BusinessError("INSTRUMENT_NOT_FOUND", "未找到合约。", 404)
            self._windows.subscribe(owner, WindowKey(symbol, PERIOD_SECONDS[period]))

    def unsubscribe_bars(self, owner: str) -> None:
        self._windows.unsubscribe(owner)

    def read_bars(
        self, symbol: str, period: Period, limit: int, before: datetime | None = None
    ) -> BarResult:
        with self._lock:
            if self._snapshot.status != "connected":
                raise BusinessError("DISCONNECTED", "行情服务已断开。")
            window = self._windows.read(WindowKey(symbol, PERIOD_SECONDS[period]))
        return select_bars(symbol, period, window, limit, before)

    def subscribe(self, owner: str, symbols: list[str]) -> None:
        """Replace one consumer's subscription without duplicating SDK references."""
        with self._lock:
            if self._catalog is None or self._snapshot.status != "connected":
                raise BusinessError("DATA_NOT_READY", "行情服务尚未就绪。")
            unique = tuple(dict.fromkeys(symbols))
            if len(unique) > 256:
                raise BusinessError(
                    "SUBSCRIPTION_LIMIT", "单次最多订阅 256 个合约。", 422
                )
            known = {item.symbol for item in self._catalog.items}
            if any(symbol not in known for symbol in unique):
                raise BusinessError("INSTRUMENT_NOT_FOUND", "订阅中存在未知合约。", 404)
            desired = set(unique) | self._requested
            for key, existing in self._subscriptions.items():
                if key != owner:
                    desired.update(existing)
            if len(desired) > 512:
                raise BusinessError(
                    "SESSION_SUBSCRIPTION_LIMIT",
                    "本次数据会话的订阅已达上限，请重新连接数据服务。",
                    409,
                )
            self._subscriptions[owner] = unique

    def unsubscribe(self, owner: str) -> None:
        with self._lock:
            self._subscriptions.pop(owner, None)

    def read_quotes(self, symbols: list[str]) -> QuotePacket:
        return self.capture_quotes(symbols)[0]

    def capture_quotes(self, symbols: list[str]) -> tuple[QuotePacket, datetime]:
        """Capture one local observation without rewriting exchange update times."""
        with self._lock:
            if self._snapshot.status != "connected":
                raise BusinessError("DISCONNECTED", "行情服务已断开。")
            packet = QuotePacket(
                items=[
                    self._quotes[symbol] for symbol in symbols if symbol in self._quotes
                ],
                pending=[
                    symbol
                    for symbol in symbols
                    if (
                        symbol not in self._quotes
                        or self._quotes[symbol].updated_at is None
                    )
                    and symbol not in self._quote_errors
                ],
                errors={
                    symbol: self._quote_errors[symbol]
                    for symbol in symbols
                    if symbol in self._quote_errors
                },
            )
            return packet, datetime.now(UTC)

    def snapshot(self) -> ConnectionSnapshot:
        with self._lock:
            return self._snapshot

    def catalog(self) -> Catalog:
        with self._lock:
            if self._catalog is None or self._snapshot.status != "connected":
                raise BusinessError("DATA_NOT_READY", "合约目录尚未就绪。")
            return self._catalog

    def start(self, username: str, password: str) -> None:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                raise BusinessError("CONNECTION_ACTIVE", "请先断开当前数据连接。", 409)
            self._catalog = None
            self._subscriptions.clear()
            self._requested.clear()
            self._quotes.clear()
            self._quote_errors.clear()
            self._windows.reset()
            self._ticks.reset()
            self._snapshot = ConnectionSnapshot(
                status="connecting", updated_at=datetime.now(UTC)
            )
            self._stop.clear()
            self._thread = Thread(
                target=self._run,
                args=(username, password),
                name="tide-market",
                daemon=True,
            )
            self._thread.start()

    def stop(self, join_timeout: float | None = 2) -> None:
        with self._lock:
            thread = self._thread
            self._stop.set()
            self._catalog = None
            self._subscriptions.clear()
            if thread is None or not thread.is_alive():
                self._snapshot = ConnectionSnapshot(updated_at=datetime.now(UTC))
                return
            self._snapshot = ConnectionSnapshot(
                status="disconnecting", updated_at=datetime.now(UTC)
            )
        thread.join(timeout=join_timeout)

    def _run(self, username: str, password: str) -> None:
        client: MarketClient | None = None
        task: asyncio.Task[Catalog] | None = None
        quote_tasks: dict[tuple[str, ...], asyncio.Task[None]] = {}
        bar_tasks: dict[WindowKey, asyncio.Task[None]] = {}
        tick_tasks: dict[str, asyncio.Task[None]] = {}
        research_tasks: dict[Future[ResearchResult], asyncio.Task[ResearchResult]] = {}
        has_bars = False
        has_ticks = False
        try:
            client = self._factory(username, password)
            password = ""
            if self._stop.is_set():
                return
            task = client.start_catalog()
            published = False
            while not self._stop.is_set():
                client.poll()
                if not published and task.done():
                    catalog = task.result()
                    with self._lock:
                        if not self._stop.is_set():
                            self._catalog = catalog
                            self._snapshot = ConnectionSnapshot(
                                status="connected", updated_at=datetime.now(UTC)
                            )
                    published = True
                if published:
                    for symbol in self._ticks.take_new():
                        tick_tasks[symbol] = client.start_ticks(symbol)
                        has_ticks = True
                    for symbol, tick_task in tuple(tick_tasks.items()):
                        if not tick_task.done():
                            continue
                        try:
                            tick_task.result()
                        except (Exception, asyncio.CancelledError) as exc:
                            logger.warning(
                                "tick_subscription_failed error_type=%s",
                                type(exc).__name__,
                            )
                            self._ticks.fail(
                                symbol,
                                "UPSTREAM_TIMEOUT"
                                if isinstance(exc, TimeoutError)
                                else "TICKS_UNAVAILABLE",
                            )
                        del tick_tasks[symbol]
                    if has_ticks:
                        for symbol, ticks in client.changed_ticks().items():
                            self._ticks.publish(symbol, ticks)
                    for future, query in self._research.take_new():
                        research_tasks[future] = client.start_research(query)
                    for future, research_task in tuple(research_tasks.items()):
                        if not research_task.done():
                            continue
                        try:
                            result: ResearchResult | BusinessError = (
                                research_task.result()
                            )
                        except (Exception, asyncio.CancelledError) as exc:
                            logger.warning(
                                "research_failed error_type=%s", type(exc).__name__
                            )
                            result = (
                                exc
                                if isinstance(exc, BusinessError)
                                else BusinessError(
                                    "UPSTREAM_TIMEOUT"
                                    if isinstance(exc, TimeoutError)
                                    else "RESEARCH_UNAVAILABLE",
                                    "研究数据未能取得，请检查数据权限后重试。",
                                    504 if isinstance(exc, TimeoutError) else 503,
                                )
                            )
                        self._research.finish(future, result)
                        del research_tasks[future]
                    for key in self._windows.take_new():
                        bar_tasks[key] = client.start_bars(key)
                        has_bars = True
                    for key, bar_task in tuple(bar_tasks.items()):
                        if not bar_task.done():
                            continue
                        try:
                            bar_task.result()
                        except (Exception, asyncio.CancelledError) as exc:
                            logger.warning(
                                "bars_subscription_failed error_type=%s",
                                type(exc).__name__,
                            )
                            self._windows.fail(
                                key,
                                "UPSTREAM_TIMEOUT"
                                if isinstance(exc, TimeoutError)
                                else "BARS_UNAVAILABLE",
                            )
                        del bar_tasks[key]
                    if has_bars:
                        for key, window in client.changed_bars().items():
                            self._windows.publish(key, window)
                    with self._lock:
                        desired = {
                            symbol
                            for group in self._subscriptions.values()
                            for symbol in group
                        }
                        new_symbols = tuple(sorted(desired - self._requested))
                        self._requested.update(new_symbols)
                    if new_symbols:
                        quote_tasks[new_symbols] = client.start_quotes(new_symbols)
                    for symbols, quote_task in tuple(quote_tasks.items()):
                        if not quote_task.done():
                            continue
                        try:
                            quote_task.result()
                        except (Exception, asyncio.CancelledError) as exc:
                            logger.warning(
                                "quote_subscription_failed error_type=%s",
                                type(exc).__name__,
                            )
                            error = QuoteFailure(
                                code="QUOTE_UNAVAILABLE",
                                message="无法订阅行情，请检查数据权限或重新连接。",
                            )
                            with self._lock:
                                self._quote_errors.update(
                                    {symbol: error for symbol in symbols}
                                )
                        del quote_tasks[symbols]
                    if self._requested:
                        changes = client.changed_quotes()
                        with self._lock:
                            self._quotes.update(changes)
                        if changes:
                            self._notify()
        except (Exception, asyncio.CancelledError) as exc:
            code = (
                exc.code if isinstance(exc, BusinessError) else "UPSTREAM_UNAVAILABLE"
            )
            message = (
                exc.message
                if isinstance(exc, BusinessError)
                else "无法读取数据服务，请重新连接。"
            )
            logger.warning(
                "market_failed code=%s error_type=%s", code, type(exc).__name__
            )
            with self._lock:
                self._catalog = None
                self._snapshot = ConnectionSnapshot(
                    status="failed",
                    error_code=code,
                    message=message,
                    updated_at=datetime.now(UTC),
                )
        finally:
            for tick_task in tick_tasks.values():
                if not tick_task.done():
                    tick_task.cancel()
                elif not tick_task.cancelled():
                    tick_task.exception()
            self._research.close()
            for research_task in research_tasks.values():
                if not research_task.done():
                    research_task.cancel()
                elif not research_task.cancelled():
                    research_task.exception()
            for bar_task in bar_tasks.values():
                if not bar_task.done():
                    bar_task.cancel()
                elif not bar_task.cancelled():
                    bar_task.exception()
            for quote_task in quote_tasks.values():
                if not quote_task.done():
                    quote_task.cancel()
                elif not quote_task.cancelled():
                    quote_task.exception()
            if task is not None and not task.done():
                task.cancel()
            try:
                if client is not None:
                    client.close()
            except Exception as exc:
                logger.error("market_close_failed error_type=%s", type(exc).__name__)
            finally:
                if self._stop.is_set():
                    with self._lock:
                        self._snapshot = ConnectionSnapshot(
                            updated_at=datetime.now(UTC)
                        )
