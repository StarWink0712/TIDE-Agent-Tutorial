"""Convert SDK data in its owning thread before publishing snapshots."""

import asyncio
import logging
import math
import time
import uuid
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Literal, Protocol, cast

from tide_business.adapters.tqsdk.sessions import sessions_from_record
from tide_business.errors import BusinessError
from tide_business.modules.history.range_schemas import HistoryRangeQuery
from tide_business.modules.history.schemas import BarWindow, WindowKey
from tide_business.modules.instruments.quote_units import with_quote_unit
from tide_business.modules.instruments.schemas import Catalog, Instrument
from tide_business.modules.market.schemas import QuoteSnapshot
from tide_business.modules.market.tick_schemas import TickWindow
from tide_business.modules.research.schemas import ResearchQuery, ResearchResult

DOMESTIC_EXCHANGES = ("CFFEX", "SHFE", "DCE", "CZCE", "INE", "GFEX")


class RecordFrame(Protocol):
    def to_dict(self, orient: Literal["records"]) -> list[dict[str, object]]: ...


def finite_number(value: object) -> float | None:
    if (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    ):
        return float(value)
    return None


def instrument_from_record(record: dict[str, object]) -> Instrument:
    expires = finite_number(record.get("expire_datetime"))
    decimals = finite_number(record.get("price_decs"))
    underlying = record.get("underlying_symbol")
    symbol = record.get("instrument_id")
    exchange = record.get("exchange_id")
    product = record.get("product_id")
    if isinstance(symbol, str) and symbol.startswith(("KQ.m@", "KQ.i@")):
        exchange, product = symbol.split("@", 1)[1].split(".", 1)
    instrument = Instrument.model_validate(
        {
            "symbol": symbol,
            "name": record.get("instrument_name"),
            "exchange_id": exchange,
            "product_id": product,
            "instrument_class": record.get("ins_class"),
            "price_tick": finite_number(record.get("price_tick")),
            "price_decimals": int(decimals) if decimals is not None else None,
            "volume_multiple": finite_number(record.get("volume_multiple")),
            "underlying_symbol": underlying
            if isinstance(underlying, str) and underlying
            else None,
            "expires_at": datetime.fromtimestamp(expires, UTC)
            if expires is not None and expires > 0
            else None,
            "trading_sessions": sessions_from_record(record),
        }
    )
    return with_quote_unit(instrument)


class TqClient:
    def __init__(self, username: str, password: str) -> None:
        self._quotes: dict[str, Mapping[str, object]] = {}
        self._first_quotes: set[str] = set()
        self._bars: dict[WindowKey, RecordFrame] = {}
        self._dirty_bars: set[WindowKey] = set()
        self._next_bar_copy = 0.0
        self._ticks: dict[str, RecordFrame] = {}
        self._dirty_ticks: set[str] = set()
        self._next_tick_copy = 0.0
        try:
            from tqsdk import TqApi, TqAuth, TqSim
        except ImportError as exc:
            raise BusinessError(
                "SDK_NOT_INSTALLED", "尚未安装行情依赖，请安装 market 扩展。"
            ) from exc
        # The upstream DEBUG logger includes authentication responses. Keep it local and silent.
        sdk_logger = logging.getLogger("TqApi")
        if not sdk_logger.handlers:
            sdk_logger.addHandler(logging.NullHandler())
        sdk_logger.propagate = False
        try:
            self._api = TqApi(
                account=TqSim(),
                auth=TqAuth(username, password),
                debug=False,
                disable_print=True,
            )
        except Exception as exc:
            if str(exc).startswith("用户权限认证失败"):
                raise BusinessError(
                    "UPSTREAM_AUTH_REQUIRED", "快期账户认证失败，请检查账户和密码。"
                ) from None
            raise BusinessError(
                "UPSTREAM_CONNECTION_FAILED", "数据服务连接失败，请检查网络和账户权限。"
            ) from None

    def start_catalog(self) -> asyncio.Task[Catalog]:
        return cast(
            asyncio.Task[Catalog],
            self._api.create_task(asyncio.wait_for(self._catalog(), timeout=30)),
        )

    async def _catalog(self) -> Catalog:
        futures = await self._api.query_quotes(
            ins_class="FUTURE",
            exchange_id=list(DOMESTIC_EXCHANGES),
            expired=False,
        )
        # Synthetic symbols belong to KQ, not their underlying exchange in SDK queries.
        synthetic = await self._api.query_quotes(ins_class=["CONT", "INDEX"])
        prefixes = tuple(
            f"KQ.{kind}@{exchange}."
            for kind in ("m", "i")
            for exchange in DOMESTIC_EXCHANGES
        )
        symbols = list(futures) + [
            symbol for symbol in synthetic if symbol.startswith(prefixes)
        ]
        if not symbols:
            raise BusinessError("CATALOG_EMPTY", "数据服务未返回合约目录。")
        frame = await self._api.query_symbol_info(symbols)
        records: list[dict[str, object]] = frame.to_dict("records")
        instruments = tuple(
            sorted(
                (instrument_from_record(row) for row in records),
                key=lambda item: item.symbol,
            )
        )
        return Catalog(
            items=instruments,
            updated_at=datetime.now(UTC),
            catalog_version=uuid.uuid4().hex,
        )

    def poll(self) -> None:
        self._api.wait_update(deadline=time.time() + 0.1)

    def start_quotes(self, symbols: tuple[str, ...]) -> asyncio.Task[None]:
        async def subscribe() -> None:
            quotes = await self._api.get_quote_list(list(symbols))
            for symbol, quote in zip(symbols, quotes, strict=True):
                self._quotes[symbol] = quote
                self._first_quotes.add(symbol)

        return cast(
            asyncio.Task[None],
            self._api.create_task(asyncio.wait_for(subscribe(), timeout=25)),
        )

    def changed_quotes(self) -> dict[str, QuoteSnapshot]:
        from tide_business.adapters.tqsdk.quotes import quote_from_record

        result = {
            symbol: quote_from_record(symbol, dict(quote))
            for symbol, quote in self._quotes.items()
            if symbol in self._first_quotes or self._api.is_changing(quote)
        }
        self._first_quotes.clear()
        return result

    def close(self) -> None:
        self._api.close()

    def read_range(self, query: HistoryRangeQuery) -> list[dict[str, object]]:
        from tide_business.modules.history.schemas import PERIOD_SECONDS

        try:
            frame = self._api.get_kline_data_series(
                query.symbol, PERIOD_SECONDS[query.period], query.start, query.end
            )
            records: list[dict[str, object]] = frame.to_dict("records")
            return records
        except Exception as error:
            if "get_kline_data_series 数据获取方式仅限专业版用户使用" in str(error):
                raise BusinessError(
                    "HISTORY_PERMISSION_REQUIRED",
                    "此历史区间查询需要 TqSdk 专业版权限。",
                    403,
                ) from None
            raise BusinessError(
                "HISTORY_UNAVAILABLE", "历史区间未能取得，请检查账户权限和网络。"
            ) from None

    def start_research(self, query: ResearchQuery) -> asyncio.Task[ResearchResult]:
        from tide_business.adapters.tqsdk.research import research_from_records
        from tide_business.modules.research.schemas import SettlementQuery

        async def read() -> ResearchResult:
            if isinstance(query, SettlementQuery):
                frame = await self._api.query_symbol_settlement(
                    query.symbol,
                    days=(query.end - query.start).days + 1,
                    start_dt=query.start,
                )
            else:
                frame = await self._api.query_symbol_ranking(
                    query.symbol,
                    ranking_type=query.metric.upper(),
                    days=1,
                    start_dt=query.day,
                )
            return research_from_records(query, frame.to_dict("records"))

        return cast(
            asyncio.Task[ResearchResult],
            self._api.create_task(asyncio.wait_for(read(), timeout=30)),
        )

    def start_bars(self, key: WindowKey) -> asyncio.Task[None]:
        async def subscribe() -> None:
            length = 10000 if key.duration_seconds == 86400 else 2000
            frame = self._api.get_kline_serial(
                key.symbol, key.duration_seconds, data_length=length
            )
            async with self._api.register_update_notify(frame) as changes:
                while not self._api.is_serial_ready(frame):
                    await changes.recv()
            self._bars[key] = frame
            self._dirty_bars.add(key)

        return cast(
            asyncio.Task[None],
            self._api.create_task(asyncio.wait_for(subscribe(), timeout=30)),
        )

    def changed_bars(self) -> dict[WindowKey, BarWindow]:
        from tide_business.adapters.tqsdk.bars import bars_from_records

        self._dirty_bars.update(
            key for key, frame in self._bars.items() if self._api.is_changing(frame)
        )
        if time.monotonic() < self._next_bar_copy:
            return {}
        self._next_bar_copy = time.monotonic() + 0.5
        changed = {
            key: bars_from_records(
                self._bars[key].to_dict("records"), key.duration_seconds
            )
            for key in self._dirty_bars
        }
        self._dirty_bars.clear()
        return changed

    def start_ticks(self, symbol: str) -> asyncio.Task[None]:
        async def subscribe() -> None:
            frame = self._api.get_tick_serial(symbol, data_length=201)
            async with self._api.register_update_notify(frame) as changes:
                while not self._api.is_serial_ready(frame):
                    await changes.recv()
            self._ticks[symbol] = frame
            self._dirty_ticks.add(symbol)

        return cast(
            asyncio.Task[None],
            self._api.create_task(asyncio.wait_for(subscribe(), timeout=30)),
        )

    def changed_ticks(self) -> dict[str, TickWindow]:
        from tide_business.adapters.tqsdk.ticks import ticks_from_records

        self._dirty_ticks.update(
            symbol
            for symbol, frame in self._ticks.items()
            if self._api.is_changing(frame)
        )
        if time.monotonic() < self._next_tick_copy:
            return {}
        self._next_tick_copy = time.monotonic() + 0.25
        changes = {
            symbol: ticks_from_records(self._ticks[symbol].to_dict("records"))
            for symbol in self._dirty_ticks
        }
        self._dirty_ticks.clear()
        return changes
