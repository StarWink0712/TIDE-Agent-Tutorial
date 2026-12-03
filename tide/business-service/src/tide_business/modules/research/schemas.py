from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SettlementQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: Literal["settlement"]
    symbol: str = Field(min_length=1, max_length=160)
    start: date
    end: date

    @model_validator(mode="after")
    def check_range(self) -> Self:
        if not 0 <= (self.end - self.start).days <= 366:
            raise ValueError("结算价查询范围须为 1 至 367 个自然日。")
        return self


class RankingQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: Literal["ranking"]
    symbol: str = Field(min_length=1, max_length=160)
    day: date
    metric: Literal["volume", "long", "short"]


ResearchQuery = Annotated[SettlementQuery | RankingQuery, Field(discriminator="kind")]


class SettlementRow(BaseModel):
    model_config = ConfigDict(frozen=True)
    day: date
    price: float | None


class RankingRow(BaseModel):
    model_config = ConfigDict(frozen=True)
    rank: int
    member: str
    quantity: float
    change: float | None


class ResearchMetadata(BaseModel):
    model_config = ConfigDict(frozen=True)
    symbol: str
    source: str = "TqSdk"
    unit: str | None = None
    received_at: datetime
    coverage_start: date | None
    coverage_end: date | None
    availability: Literal["available", "no-coverage"]


class SettlementResult(ResearchMetadata):
    kind: Literal["settlement"] = "settlement"
    rows: tuple[SettlementRow, ...]


class RankingResult(ResearchMetadata):
    kind: Literal["ranking"] = "ranking"
    day: date
    metric: Literal["volume", "long", "short"]
    scope: str = "合约会员排名"
    rows: tuple[RankingRow, ...]


ResearchResult = SettlementResult | RankingResult
