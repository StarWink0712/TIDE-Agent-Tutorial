from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DepthLevel(BaseModel):
    model_config = ConfigDict(frozen=True)
    level: int
    price: float
    volume: float


class QuoteSnapshot(BaseModel):
    model_config = ConfigDict(frozen=True)
    symbol: str
    updated_at: datetime | None = None
    last_price: float | None = None
    pre_settlement: float | None = None
    change: float | None = None
    change_amount: float | None = None
    open: float | None = None
    high: float | None = None
    low: float | None = None
    upper_limit: float | None = None
    lower_limit: float | None = None
    volume: float | None = None
    open_interest: float | None = None
    position_change: float | None = None
    asks: tuple[DepthLevel, ...] = ()
    bids: tuple[DepthLevel, ...] = ()


class QuoteFailure(BaseModel):
    model_config = ConfigDict(frozen=True)
    code: str
    message: str


class QuotePacket(BaseModel):
    items: list[QuoteSnapshot]
    pending: list[str]
    errors: dict[str, QuoteFailure]


class SubscribeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["subscribe"]
    request_id: int = Field(ge=1, strict=True)
    symbols: list[str] = Field(max_length=256)
