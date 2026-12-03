from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Tick(BaseModel):
    model_config = ConfigDict(frozen=True)
    id: str
    time: datetime
    time_ns: str
    price: float | None
    cumulative_volume: float | None
    open_interest: float | None
    volume_delta: float | None
    position_change: float | None


class TickWindow(BaseModel):
    model_config = ConfigDict(frozen=True)
    items: tuple[Tick, ...]
    source_time: datetime | None
    received_at: datetime


class TickResult(BaseModel):
    symbol: str
    status: Literal["waiting", "ready"]
    items: tuple[Tick, ...] = ()
    source_time: datetime | None = None
    received_at: datetime | None = None
    partial: bool = False


class TickSubscribeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["subscribe_ticks"]
    request_id: int = Field(ge=1, strict=True)
    symbol: str = Field(min_length=1, max_length=160)
    limit: int = Field(default=50, ge=1, le=200)
