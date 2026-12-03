from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Period = Literal["1m", "5m", "15m", "1h", "1d", "1w", "1mo", "1y"]
PERIOD_SECONDS: dict[Period, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "1d": 86400,
    "1w": 86400,
    "1mo": 86400,
    "1y": 86400,
}


@dataclass(frozen=True)
class WindowKey:
    symbol: str
    duration_seconds: int


class Bar(BaseModel):
    model_config = ConfigDict(frozen=True)
    time: datetime
    time_ns: str
    trading_day: date | None = None
    open: float | None
    high: float | None
    low: float | None
    close: float | None
    volume: float | None
    open_interest: float | None
    closed: bool | None = None
    source_count: int = 1


class BarWindow(BaseModel):
    model_config = ConfigDict(frozen=True)
    items: tuple[Bar, ...]
    source_time: datetime | None
    received_at: datetime
    earlier_available: bool


class BarResult(BaseModel):
    symbol: str
    period: Period
    items: list[Bar]
    status: Literal["waiting", "ready"]
    source_time: datetime | None = None
    received_at: datetime | None = None
    has_more: bool = False
    history_limit_reached: bool = False
    coverage_complete: bool | None = None
    partial: bool = False


class BarSubscribeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["subscribe_bars"]
    request_id: int = Field(ge=1, strict=True)
    symbol: str = Field(min_length=1, max_length=160)
    period: Period
    limit: int = Field(default=300, ge=1, le=1000)
