from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from tide_business.modules.instruments.schemas import QuoteUnit


class TermQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product: str = Field(pattern=r"^[A-Z]+\.[A-Za-z0-9]+$", max_length=80)
    basis: Literal["settlement"]
    day: date


class TermPoint(BaseModel):
    symbol: str
    expiry: date | None
    price: float | None
    day: date | None


class TermResult(BaseModel):
    source: Literal["TqSdk"] = "TqSdk"
    universe: Literal["current-catalog"] = "current-catalog"
    product: str
    basis: Literal["settlement"] = "settlement"
    day: date
    quote_unit: QuoteUnit
    catalog_version: str
    received_at: datetime
    rows: list[TermPoint]
