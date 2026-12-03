import asyncio
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.instruments.schemas import Catalog, Instrument, QuoteUnit
from tide_business.modules.research.reader import read_research
from tide_business.modules.research.schemas import SettlementQuery, SettlementResult
from tide_business.modules.research.term_schemas import TermPoint, TermQuery, TermResult

CST = ZoneInfo("Asia/Shanghai")


def term_instruments(
    catalog: Catalog, product: str
) -> tuple[list[Instrument], QuoteUnit]:
    instruments = [
        item
        for item in catalog.items
        if item.instrument_class == "FUTURE"
        and f"{item.exchange_id}.{item.product_id}" == product
    ]
    if not instruments:
        raise BusinessError("INSTRUMENT_NOT_FOUND", "未找到该品种的月份合约。", 404)
    if len(instruments) > 24:
        raise BusinessError("TERM_LIMIT", "单次期限结构最多查询 24 个月份合约。", 422)
    unit = instruments[0].quote_unit
    if unit is None or any(item.quote_unit is None for item in instruments):
        raise BusinessError("QUOTE_UNIT_UNKNOWN", "尚未取得合约报价单位。", 422)
    if any(item.quote_unit != unit for item in instruments):
        raise BusinessError(
            "INCOMPATIBLE_QUOTE_UNITS", "月份合约的报价口径不一致。", 422
        )
    instruments.sort(
        key=lambda item: (
            item.expires_at.astimezone(CST).date() if item.expires_at else date.max,
            item.symbol,
        )
    )
    return instruments, unit


async def query_term(worker: MarketWorker, query: TermQuery) -> TermResult:
    catalog = worker.catalog()
    instruments, unit = term_instruments(catalog, query.product)

    async def read(item: Instrument) -> TermPoint:
        result = await read_research(
            worker,
            SettlementQuery(
                kind="settlement",
                symbol=item.symbol,
                start=query.day,
                end=query.day,
            ),
        )
        assert isinstance(result, SettlementResult)
        row = next((row for row in result.rows if row.day == query.day), None)
        return TermPoint(
            symbol=item.symbol,
            expiry=item.expires_at.astimezone(CST).date() if item.expires_at else None,
            price=row.price if row else None,
            day=query.day if row else None,
        )

    rows = []
    for offset in range(0, len(instruments), 4):
        tasks = [
            asyncio.create_task(read(item)) for item in instruments[offset : offset + 4]
        ]
        try:
            rows.extend(await asyncio.gather(*tasks))
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    if worker.catalog().catalog_version != catalog.catalog_version:
        raise BusinessError("CATALOG_CHANGED", "合约目录已更新，请重新查询。", 409)
    return TermResult(
        product=query.product,
        day=query.day,
        quote_unit=unit,
        catalog_version=catalog.catalog_version,
        received_at=datetime.now(UTC),
        rows=rows,
    )
