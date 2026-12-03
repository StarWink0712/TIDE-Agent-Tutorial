from datetime import date, datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class TradingSession(BaseModel):
    model_config = ConfigDict(frozen=True)
    kind: Literal["day", "night"]
    start: str = Field(pattern=r"^\d{2}:[0-5]\d:[0-5]\d$")
    end: str = Field(pattern=r"^\d{2}:[0-5]\d:[0-5]\d$")

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.start >= self.end:
            raise ValueError("交易时段结束时间必须晚于开始时间。")
        return self


class QuoteUnit(BaseModel):
    model_config = ConfigDict(frozen=True)
    label: str
    source_url: str
    published_on: date | None
    reviewed_on: date


class Instrument(BaseModel):
    model_config = ConfigDict(frozen=True)

    symbol: str
    name: str
    exchange_id: str
    product_id: str
    instrument_class: Literal["FUTURE", "CONT", "INDEX"]
    price_tick: float | None = None
    price_decimals: int | None = None
    volume_multiple: float | None = None
    underlying_symbol: str | None = None
    expires_at: datetime | None = None
    trading_sessions: tuple[TradingSession, ...] = ()
    quote_unit: QuoteUnit | None = None


class Catalog(BaseModel):
    model_config = ConfigDict(frozen=True)

    items: tuple[Instrument, ...]
    updated_at: datetime
    catalog_version: str


class InstrumentPage(BaseModel):
    items: list[Instrument]
    total: int
    updated_at: datetime
    catalog_version: str
