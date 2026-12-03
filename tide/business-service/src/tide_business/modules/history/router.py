import asyncio
from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import AwareDatetime

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError
from tide_business.modules.history.range_schemas import (
    HistoryRangeQuery,
    HistoryRangeResult,
)
from tide_business.modules.history.reader import read_windows
from tide_business.modules.history.schemas import BarResult, Period

router = APIRouter(prefix="/api/v1/history", tags=["history"])


@router.post("/range", operation_id="query_history_range")
async def history_range(
    query: HistoryRangeQuery, request: Request, runtime: RuntimeDependency
) -> HistoryRangeResult:
    if runtime.history_ranges is None:
        raise BusinessError("NOT_READY", "历史查询服务尚未就绪。")
    task = asyncio.create_task(runtime.history_ranges.query(query))
    try:
        while not task.done():
            await asyncio.wait({task}, timeout=0.1)
            if await request.is_disconnected():
                raise BusinessError("QUERY_CANCELLED", "历史查询已取消。", 499)
        return task.result()
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


@router.get("/bars", operation_id="get_bar_window")
async def bars(
    runtime: RuntimeDependency,
    symbol: Annotated[str, Query(min_length=1, max_length=160)],
    period: Period = "1d",
    limit: Annotated[int, Query(ge=1, le=1000)] = 300,
    before: AwareDatetime | None = None,
) -> BarResult:
    """Read the SDK's available window; before is an exclusive source-time bound."""
    return (
        await read_windows(
            runtime.data_connection.worker, [symbol], period, limit, before
        )
    )[0]
