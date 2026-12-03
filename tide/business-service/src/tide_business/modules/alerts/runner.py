import asyncio
import logging
import math
from datetime import UTC, datetime

from sqlalchemy.exc import SQLAlchemyError

from tide_business.adapters.storage import Storage
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.alerts.schemas import AlertSnapshot, AlertStatus, RuleStatus
from tide_business.modules.alerts.service import (
    commit_trigger,
    fresh_price,
    meets_threshold,
    read_events,
    restore_rules,
)
from tide_business.modules.preferences.schemas import AlertRule

logger = logging.getLogger(__name__)


class AlertRunner:
    def __init__(self, storage: Storage, worker: MarketWorker) -> None:
        self.storage = storage
        self.worker = worker
        self.snapshot = AlertSnapshot()
        self._loop = asyncio.get_running_loop()
        self._wake = asyncio.Event()
        self._config_dirty = True
        self._events_dirty = True
        self._stopping = False
        self._rules: list[AlertRule] = []
        self._consumed: set[tuple[str, str]] = set()
        self._subscription: tuple[datetime | None, tuple[str, ...]] | None = None
        self._remove_listener = worker.add_listener(self.wake)
        self._task = asyncio.create_task(self._run(), name="tide-alerts")
        self._task.add_done_callback(self._finished)

    def _interrupted(self, message: str) -> AlertSnapshot:
        return AlertSnapshot(
            rules=tuple(
                RuleStatus(
                    rule_id=rule.id,
                    activation_id=rule.activation_id,
                    status="triggered"
                    if (rule.id, rule.activation_id) in self._consumed
                    else "interrupted",
                )
                for rule in self._rules
            ),
            events=self.snapshot.events,
            error=message,
        )

    def _finished(self, task: asyncio.Task[None]) -> None:
        if not task.cancelled() and (error := task.exception()) is not None:
            logger.error("alert_runner_stopped error_type=%s", type(error).__name__)
            self.snapshot = self._interrupted("提醒服务已停止，请重启 TIDE。")

    def wake(self) -> None:
        self._loop.call_soon_threadsafe(self._wake.set)

    def changed(self, *, config: bool = False) -> None:
        def notify() -> None:
            self._config_dirty = self._config_dirty or config
            self._events_dirty = True
            self._wake.set()

        self._loop.call_soon_threadsafe(notify)

    async def close(self) -> None:
        self._remove_listener()
        self._stopping = True
        self._wake.set()
        await self._task
        self.worker.unsubscribe("alerts-0")
        self.worker.unsubscribe("alerts-1")

    async def _run(self) -> None:
        while not self._stopping:
            self._wake.clear()
            try:
                await self._cycle()
            except (BusinessError, SQLAlchemyError) as error:
                logger.warning("alert_cycle_failed error_type=%s", type(error).__name__)
                self._config_dirty = True
                self.snapshot = self._interrupted("提醒服务暂不可用。")
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=1)
            except TimeoutError:
                pass

    async def _cycle(self) -> None:
        if self._config_dirty:
            self._config_dirty = False
            self._rules, self._consumed = await asyncio.to_thread(
                restore_rules, self.storage
            )
            self._subscription = None
        now = datetime.now(UTC)
        active = [
            rule
            for rule in self._rules
            if rule.enabled
            and rule.expires_at > now
            and (rule.id, rule.activation_id) not in self._consumed
        ]
        statuses = {
            rule.id: RuleStatus(
                rule_id=rule.id, activation_id=rule.activation_id, status="triggered"
            )
            for rule in self._rules
            if (rule.id, rule.activation_id) in self._consumed
        }
        connection = self.worker.snapshot()
        if connection.status != "connected":
            self._subscription = None
            statuses.update(
                {
                    rule.id: RuleStatus(
                        rule_id=rule.id,
                        activation_id=rule.activation_id,
                        status="interrupted",
                    )
                    for rule in active
                }
            )
        else:
            instruments = {item.symbol: item for item in self.worker.catalog().items}
            eligible = []
            for rule in active:
                item = instruments.get(rule.symbol)
                valid = (
                    item is not None
                    and item.instrument_class == "FUTURE"
                    and item.price_tick is not None
                    and item.price_tick > 0
                    and (item.expires_at is None or item.expires_at > now)
                )
                if valid and item is not None and item.price_tick is not None:
                    ratio = rule.threshold / item.price_tick
                    valid = math.isfinite(ratio) and abs(ratio - round(ratio)) < 1e-6
                if valid:
                    eligible.append(rule)
                else:
                    statuses[rule.id] = RuleStatus(
                        rule_id=rule.id,
                        activation_id=rule.activation_id,
                        status="unavailable",
                    )
            symbols = tuple(sorted({rule.symbol for rule in eligible}))
            signature = (connection.updated_at, symbols)
            if self._subscription != signature:
                self.worker.subscribe("alerts-0", list(symbols[:256]))
                self.worker.subscribe("alerts-1", list(symbols[256:]))
                self._subscription = signature
            packet = self.worker.read_quotes(list(symbols))
            quotes = {item.symbol: item for item in packet.items}
            for rule in eligible:
                quote = quotes.get(rule.symbol)
                state: AlertStatus = (
                    "waiting"
                    if quote is None or quote.updated_at is None
                    else "interrupted"
                )
                if rule.symbol in packet.errors:
                    statuses[rule.id] = RuleStatus(
                        rule_id=rule.id,
                        activation_id=rule.activation_id,
                        status="unavailable",
                    )
                    continue
                if quote is not None and fresh_price(quote, now):
                    state = "monitoring"
                    if (
                        meets_threshold(rule, quote)
                        and await asyncio.to_thread(
                            commit_trigger, self.storage, rule, quote
                        )
                        is not None
                    ):
                        state = "triggered"
                        self._consumed.add((rule.id, rule.activation_id))
                        self._events_dirty = True
                statuses[rule.id] = RuleStatus(
                    rule_id=rule.id, activation_id=rule.activation_id, status=state
                )
        events = self.snapshot.events
        if self._events_dirty:
            self._events_dirty = False
            events = tuple(
                (await asyncio.to_thread(read_events, self.storage, None, 1000)).items
            )
        self.snapshot = AlertSnapshot(rules=tuple(statuses.values()), events=events)
