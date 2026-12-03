import uuid
from datetime import UTC, datetime

from sqlalchemy import select, tuple_, update
from sqlalchemy.orm import Session

from tide_business.adapters.storage import Storage
from tide_business.errors import BusinessError
from tide_business.modules.alerts.models import ActivationRow, EventRow
from tide_business.modules.alerts.schemas import (
    EventPage,
    NotificationRecord,
    TriggerRecord,
)
from tide_business.modules.market.schemas import QuoteSnapshot
from tide_business.modules.preferences.models import WorkspaceRow
from tide_business.modules.preferences.schemas import AlertRule, WorkspaceDocument


def register_activations(session: Session, rules: list[AlertRule]) -> None:
    if not rules:
        return
    existing = {
        (row.rule_id, row.activation_id): row
        for row in session.scalars(
            select(ActivationRow).where(
                tuple_(ActivationRow.rule_id, ActivationRow.activation_id).in_(
                    [(rule.id, rule.activation_id) for rule in rules]
                )
            )
        )
    }
    for rule in rules:
        key = (rule.id, rule.activation_id)
        definition = rule.model_dump_json(by_alias=True)
        row = existing.get(key)
        if row is None:
            session.add(
                ActivationRow(
                    rule_id=rule.id,
                    activation_id=rule.activation_id,
                    rule_json=definition,
                )
            )
        elif row.rule_json != definition:
            raise BusinessError(
                "ALERT_ACTIVATION_CONFLICT",
                "修改提醒或重新启用时需要新的启用标识。",
                409,
            )


def restore_rules(storage: Storage) -> tuple[list[AlertRule], set[tuple[str, str]]]:
    with storage.sessions.begin() as session:
        document = session.scalar(
            update(WorkspaceRow)
            .where(WorkspaceRow.id == 1)
            .values(revision=WorkspaceRow.revision)
            .returning(WorkspaceRow.document_json)
        )
        rules = (
            WorkspaceDocument.model_validate_json(document).sections.alerts.rules
            if document
            else []
        )
        register_activations(session, rules)
        consumed = {
            (entry.rule_id, entry.activation_id)
            for entry in session.scalars(
                select(ActivationRow).where(
                    ActivationRow.event_id.is_not(None),
                    tuple_(ActivationRow.rule_id, ActivationRow.activation_id).in_(
                        [(rule.id, rule.activation_id) for rule in rules]
                    ),
                )
            )
        }
        return rules, consumed


def fresh_price(quote: QuoteSnapshot, now: datetime) -> bool:
    return (
        quote.last_price is not None
        and quote.updated_at is not None
        and -5 <= (now - quote.updated_at).total_seconds() <= 30
    )


def meets_threshold(rule: AlertRule, quote: QuoteSnapshot) -> bool:
    if quote.last_price is None:
        return False
    return (
        quote.last_price >= rule.threshold
        if rule.operator == "gte"
        else quote.last_price <= rule.threshold
    )


def commit_trigger(
    storage: Storage, candidate: AlertRule, quote: QuoteSnapshot
) -> TriggerRecord | None:
    now = datetime.now(UTC)
    if not fresh_price(quote, now) or quote.symbol != candidate.symbol:
        return None
    assert quote.last_price is not None and quote.updated_at is not None
    if candidate.expires_at <= now or not candidate.enabled:
        return None
    if not meets_threshold(candidate, quote):
        return None
    with storage.sessions.begin() as session:
        # Acquire SQLite's writer slot before comparing a candidate to current config.
        document = session.scalar(
            update(WorkspaceRow)
            .where(WorkspaceRow.id == 1)
            .values(revision=WorkspaceRow.revision)
            .returning(WorkspaceRow.document_json)
        )
        if document is None:
            return None
        rules = WorkspaceDocument.model_validate_json(document).sections.alerts.rules
        if not any(rule == candidate for rule in rules):
            return None
        now = datetime.now(UTC)
        if candidate.expires_at <= now or not fresh_price(quote, now):
            return None
        activation = session.get(ActivationRow, (candidate.id, candidate.activation_id))
        if activation is None or activation.event_id is not None:
            return None
        record = TriggerRecord(
            event_id=uuid.uuid4().hex,
            rule=candidate,
            price=quote.last_price,
            occurred_at=quote.updated_at,
            created_at=now,
        )
        activation.event_id = record.event_id
        session.add(
            EventRow(
                event_id=record.event_id,
                rule_id=candidate.id,
                activation_id=candidate.activation_id,
                event_json=record.model_dump_json(),
                read=False,
            )
        )
        return record


def read_events(
    storage: Storage, before: int | None = None, limit: int = 200
) -> EventPage:
    query = select(EventRow).order_by(EventRow.sequence.desc()).limit(limit + 1)
    if before is not None:
        query = query.where(EventRow.sequence < before)
    with storage.sessions() as session:
        rows = list(session.scalars(query))
        items = [
            NotificationRecord(
                **TriggerRecord.model_validate_json(row.event_json).model_dump(),
                sequence=row.sequence,
                read=row.read,
            )
            for row in rows[:limit]
        ]
        return EventPage(
            items=items, next_before=items[-1].sequence if len(rows) > limit else None
        )


def mark_read(storage: Storage, event_ids: list[str]) -> None:
    with storage.sessions.begin() as session:
        session.execute(
            update(EventRow).where(EventRow.event_id.in_(event_ids)).values(read=True)
        )
