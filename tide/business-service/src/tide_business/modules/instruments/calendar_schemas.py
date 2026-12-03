from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class CalendarDay(BaseModel):
    model_config = ConfigDict(frozen=True)
    day: date
    trading: bool


class CalendarMonth(BaseModel):
    month: str
    source: str = "Shinny calendar"
    source_url: str = "https://files.shinnytech.com/shinny_chinese_holiday.json"
    coverage_start: date
    coverage_end: date
    fetched_at: datetime
    stale: bool
    days: tuple[CalendarDay, ...]
