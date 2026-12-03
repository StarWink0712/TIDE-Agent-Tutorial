from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from tide_business.modules.preferences.schemas import AlertRule


class TriggerRecord(BaseModel):
    model_config = ConfigDict(frozen=True)
    event_id: str
    rule: AlertRule
    price: float
    occurred_at: datetime
    created_at: datetime


class NotificationRecord(TriggerRecord):
    sequence: int
    read: bool


AlertStatus = Literal[
    "waiting", "monitoring", "interrupted", "unavailable", "triggered"
]


class RuleStatus(BaseModel):
    model_config = ConfigDict(frozen=True)
    rule_id: str
    activation_id: str
    status: AlertStatus


class AlertSnapshot(BaseModel):
    model_config = ConfigDict(frozen=True)
    rules: tuple[RuleStatus, ...] = ()
    events: tuple[NotificationRecord, ...] = ()
    error: str | None = None


class ReadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_ids: list[Annotated[str, Field(min_length=1, max_length=64)]] = Field(
        min_length=1, max_length=1000
    )


class EventPage(BaseModel):
    items: list[NotificationRecord]
    next_before: int | None
