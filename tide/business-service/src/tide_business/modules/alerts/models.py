from sqlalchemy import Boolean, Integer, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class AlertsBase(DeclarativeBase):
    pass


class ActivationRow(AlertsBase):
    __tablename__ = "alert_activations"
    rule_id: Mapped[str] = mapped_column(Text, primary_key=True)
    activation_id: Mapped[str] = mapped_column(Text, primary_key=True)
    rule_json: Mapped[str] = mapped_column(Text)
    event_id: Mapped[str | None] = mapped_column(Text)


class EventRow(AlertsBase):
    __tablename__ = "alert_events"
    __table_args__ = (UniqueConstraint("rule_id", "activation_id"),)
    sequence: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_id: Mapped[str] = mapped_column(Text, unique=True)
    rule_id: Mapped[str] = mapped_column(Text)
    activation_id: Mapped[str] = mapped_column(Text)
    event_json: Mapped[str] = mapped_column(Text)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
