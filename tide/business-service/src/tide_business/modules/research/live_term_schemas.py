from datetime import date, datetime
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, Field

from tide_business.modules.instruments.schemas import QuoteUnit

MAX_QUOTE_AGE: Final = 30
FUTURE_TOLERANCE: Final = 5
QuoteState = Literal["ready", "waiting", "missing", "stale", "future", "error"]


class LiveTermQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product: str = Field(pattern=r"^[A-Z]+\.[A-Za-z0-9]+$", max_length=80)
    basis: Literal["last"]


class LiveTermPoint(BaseModel):
    symbol: str
    expiry: date | None
    price: float | None
    quote_at: datetime | None
    state: QuoteState
    error_code: str | None = None


class LiveTermResult(BaseModel):
    source: Literal["TqSdk"] = "TqSdk"
    universe: Literal["current-catalog"] = "current-catalog"
    observation: Literal["local-latest-quotes"] = "local-latest-quotes"
    product: str
    basis: Literal["last"] = "last"
    captured_at: datetime
    max_quote_age_seconds: Literal[30] = MAX_QUOTE_AGE
    future_tolerance_seconds: Literal[5] = FUTURE_TOLERANCE
    quote_unit: QuoteUnit
    catalog_version: str
    rows: list[LiveTermPoint]
