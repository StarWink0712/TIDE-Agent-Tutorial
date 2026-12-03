from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from tide_business.modules.history.schemas import Period

Window = Annotated[int, Field(ge=2, le=60, strict=True)]


class IndicatorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    id: str = Field(min_length=1, max_length=80)


class MaRequest(IndicatorRequest):
    name: Literal["MA"]
    period: Window = 20


class BollRequest(IndicatorRequest):
    name: Literal["BOLL"]
    period: Window = 20
    multiplier: float = Field(default=2, ge=0.5, le=5, multiple_of=0.5, strict=True)


class MacdRequest(IndicatorRequest):
    name: Literal["MACD"]
    fast: Window = 12
    slow: Window = 26
    signal: Window = 9

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.fast >= self.slow:
            raise ValueError("MACD 快线必须小于慢线。")
        return self


class RsiRequest(IndicatorRequest):
    name: Literal["RSI"]
    period: Window = 14


class RawRequest(IndicatorRequest):
    name: Literal["VOLUME", "OPEN_INTEREST"]


Indicator = Annotated[
    MaRequest | BollRequest | MacdRequest | RsiRequest | RawRequest,
    Field(discriminator="name"),
]


class IndicatorQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = Field(min_length=1, max_length=160)
    period: Period = "1d"
    limit: int = Field(default=300, ge=1, le=1000, strict=True)
    before: AwareDatetime | None = None
    indicators: list[Indicator] = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def unique_ids(self) -> Self:
        ids = [item.id for item in self.indicators]
        if len(ids) != len(set(ids)):
            raise ValueError("指标请求 ID 不能重复。")
        return self


class ParameterDefinition(BaseModel):
    default: float
    minimum: float
    maximum: float
    step: float


class IndicatorDefinition(BaseModel):
    name: Literal["MA", "BOLL", "MACD", "RSI", "VOLUME", "OPEN_INTEREST"]
    parameters: dict[str, ParameterDefinition]
    outputs: tuple[str, ...]
    initialization: str


class IndicatorCatalog(BaseModel):
    version: str = "tide-indicators-v1"
    items: tuple[IndicatorDefinition, ...]


Reason = Literal["insufficient_history", "missing_source"]


class IndicatorPoint(BaseModel):
    time: datetime
    time_ns: str
    value: float | None
    reason: Reason | None
    closed: bool | None


class IndicatorSeries(BaseModel):
    id: str
    name: str
    parameters: dict[str, int | float]
    output: str
    points: list[IndicatorPoint]
    reset_times: list[datetime] = Field(default_factory=list)


class IndicatorResult(BaseModel):
    symbol: str
    period: Period
    version: str = "tide-indicators-v1"
    input_start: datetime | None
    input_end: datetime | None
    input_count: int
    source_time: datetime | None
    received_at: datetime | None
    partial: bool
    history_limit_reached: bool
    series: list[IndicatorSeries]
