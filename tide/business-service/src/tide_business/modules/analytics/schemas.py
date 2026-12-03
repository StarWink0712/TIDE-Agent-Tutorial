from datetime import datetime
from typing import Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from tide_business.modules.history.schemas import BarResult, Period


class ComparisonQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbols: list[Annotated[str, Field(min_length=1, max_length=160)]] = Field(
        min_length=1, max_length=16
    )
    period: Period = "1d"
    count: int = Field(default=20, ge=0, le=1000, strict=True)

    @model_validator(mode="after")
    def unique_symbols(self) -> Self:
        if len(self.symbols) != len(set(self.symbols)):
            raise ValueError("对比合约不能重复。")
        return self


class SeriesStatistics(BaseModel):
    high: float
    low: float
    change_percent: float | None
    amplitude: float | None
    volume: float | None
    position_change: float | None


class ComparisonRow(BaseModel):
    bars: BarResult
    statistics: SeriesStatistics


class ComparisonResult(BaseModel):
    period: Period
    method: str = "aligned-close-v1"
    times: list[datetime]
    rows: list[ComparisonRow]
    window_limit: int = 1000
