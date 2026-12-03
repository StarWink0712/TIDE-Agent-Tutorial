from datetime import timedelta
from typing import Literal, Self
from zoneinfo import ZoneInfo

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from tide_business.modules.history.schemas import PERIOD_SECONDS, BarResult, Period

MAX_RANGE_BARS = 12000


class HistoryRangeQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    symbol: str = Field(min_length=1, max_length=160)
    period: Period
    start: AwareDatetime
    end: AwareDatetime

    @model_validator(mode="after")
    def bounded_range(self) -> Self:
        span = self.end - self.start
        if span <= timedelta(0):
            raise ValueError("结束时间必须晚于开始时间。")
        if (
            span > timedelta(days=3660)
            or span.total_seconds() > PERIOD_SECONDS[self.period] * MAX_RANGE_BARS
        ):
            raise ValueError("区间超过 12000 个周期或 3660 天，请缩小范围。")
        if self.period in {"1w", "1mo", "1y"}:
            for boundary in (self.start, self.end):
                local = boundary.astimezone(ZoneInfo("Asia/Shanghai"))
                midnight = (
                    local.hour == local.minute == local.second == local.microsecond == 0
                )
                if self.period == "1w":
                    aligned = local.weekday() == 0
                elif self.period == "1mo":
                    aligned = local.day == 1
                else:
                    aligned = local.month == local.day == 1
                if not midnight or not aligned:
                    raise ValueError(
                        "周/月/年区间须以北京时间的周一/月初/元旦零点为起止边界。"
                    )
        return self


class HistoryRangeResult(BarResult):
    requested_start: AwareDatetime
    requested_end: AwareDatetime
    source: Literal["TqSdk"] = "TqSdk"


class RangeFailure(BaseModel):
    code: str
    message: str
    status: int = Field(ge=400, le=599)


class RangeReply(BaseModel):
    model_config = ConfigDict(extra="forbid")
    result: HistoryRangeResult | None = None
    error: RangeFailure | None = None

    @model_validator(mode="after")
    def one_outcome(self) -> Self:
        if (self.result is None) == (self.error is None):
            raise ValueError("区间进程须返回一个结果或错误。")
        return self
