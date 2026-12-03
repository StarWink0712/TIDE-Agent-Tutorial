import asyncio

from fastapi import APIRouter

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError
from tide_business.modules.analytics.indicator_catalog import CATALOG
from tide_business.modules.analytics.indicator_schemas import (
    IndicatorCatalog,
    IndicatorQuery,
    IndicatorResult,
)
from tide_business.modules.analytics.indicators import calculate_indicators
from tide_business.modules.analytics.schemas import ComparisonQuery, ComparisonResult
from tide_business.modules.analytics.service import compare_windows
from tide_business.modules.analytics.spread_schemas import SpreadQuery, SpreadResult
from tide_business.modules.analytics.spreads import calculate_spread, spread_unit
from tide_business.modules.history.reader import read_windows
from tide_business.modules.instruments.service import require_instrument

router = APIRouter(prefix="/api/v1/analytics", tags=["analytics"])


@router.post("/spreads", operation_id="calculate_contract_spread")
async def spreads(query: SpreadQuery, runtime: RuntimeDependency) -> SpreadResult:
    worker = runtime.data_connection.worker
    catalog = worker.catalog()
    unit = spread_unit(
        require_instrument(catalog, query.a), require_instrument(catalog, query.b)
    )
    a, b = await read_windows(worker, [query.a, query.b], query.period, 1000)
    if worker.catalog().catalog_version != catalog.catalog_version:
        raise BusinessError("CATALOG_CHANGED", "合约目录已更新，请重新查询。", 409)
    return calculate_spread(a, b, unit, query.count)


@router.get("/indicators", operation_id="get_indicator_catalog")
def indicator_catalog() -> IndicatorCatalog:
    return CATALOG


@router.post("/indicators/query", operation_id="query_indicators")
async def indicators(
    query: IndicatorQuery, runtime: RuntimeDependency
) -> IndicatorResult:
    window = (
        await read_windows(
            runtime.data_connection.worker,
            [query.symbol],
            query.period,
            query.limit,
            query.before,
        )
    )[0]
    return await asyncio.to_thread(calculate_indicators, window, query.indicators)


@router.post("/comparisons", operation_id="compare_market_windows")
async def comparisons(
    query: ComparisonQuery, runtime: RuntimeDependency
) -> ComparisonResult:
    windows = await read_windows(
        runtime.data_connection.worker, query.symbols, query.period, 1000
    )
    return compare_windows(windows, query.count)
