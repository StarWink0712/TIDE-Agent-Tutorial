from typing import Annotated, Literal

from fastapi import APIRouter, Query

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError
from tide_business.modules.instruments.calendar_schemas import CalendarMonth
from tide_business.modules.instruments.schemas import Instrument, InstrumentPage
from tide_business.modules.instruments.service import (
    require_instrument,
    search_instruments,
)

router = APIRouter(prefix="/api/v1/instruments", tags=["instruments"])


@router.get("/calendar", operation_id="get_trading_calendar")
def calendar(
    runtime: RuntimeDependency,
    month: Annotated[str, Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")],
) -> CalendarMonth:
    if runtime.calendar is None:
        raise BusinessError("NOT_READY", "交易日历尚未就绪。")
    return runtime.calendar.month(month)


@router.get("", operation_id="search_instruments")
def instruments(
    runtime: RuntimeDependency,
    q: Annotated[str, Query(max_length=100)] = "",
    exchange_id: str | None = None,
    instrument_class: Literal["FUTURE", "CONT", "INDEX"] | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    catalog_version: str | None = None,
) -> InstrumentPage:
    return search_instruments(
        runtime.data_connection.worker.catalog(),
        q,
        exchange_id,
        instrument_class,
        offset,
        limit,
        catalog_version,
    )


@router.get("/detail", operation_id="get_instrument")
def detail(
    runtime: RuntimeDependency,
    symbol: Annotated[str, Query(min_length=1, max_length=128)],
) -> Instrument:
    return require_instrument(runtime.data_connection.worker.catalog(), symbol)
