from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from tide_business.modules.history.schemas import BarResult, Period
from tide_business.modules.instruments.schemas import QuoteUnit


class SpreadQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    a: str = Field(min_length=1, max_length=160)
    b: str = Field(min_length=1, max_length=160)
    period: Period
    count: int = Field(default=20, ge=0, le=1000, strict=True)


class SpreadPoint(BaseModel):
    time: datetime
    value: float


class SpreadResult(BaseModel):
    method: Literal["aligned-spread-v1"] = "aligned-spread-v1"
    source: Literal["TqSdk"] = "TqSdk"
    period: Period
    quote_unit: QuoteUnit
    a: BarResult
    b: BarResult
    points: list[SpreadPoint]
