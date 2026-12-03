"""Capture original Tick rows and conservative adjacent-snapshot differences."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from tide_business.adapters.tqsdk.client import finite_number
from tide_business.errors import BusinessError
from tide_business.modules.market.tick_schemas import Tick, TickWindow

CST = ZoneInfo("Asia/Shanghai")


def ticks_from_records(records: list[dict[str, object]]) -> TickWindow:
    ticks: list[Tick] = []
    previous_id: int | None = None
    previous_ns = 0
    for record in records:
        raw_id = finite_number(record.get("id"))
        if raw_id is None or raw_id < 0:
            continue
        raw_time = finite_number(record.get("datetime"))
        if (
            not raw_id.is_integer()
            or raw_time is None
            or raw_time <= 0
            or not raw_time.is_integer()
        ):
            raise BusinessError("INVALID_UPSTREAM_DATA", "Tick 序列编号或时间无效。")
        identifier, stamp_ns = int(raw_id), int(raw_time)
        if previous_id is not None and (
            identifier <= previous_id or stamp_ns < previous_ns
        ):
            raise BusinessError("INVALID_UPSTREAM_DATA", "Tick 序列顺序无效。")
        stamp = datetime.fromtimestamp(stamp_ns // 1_000_000_000, CST).replace(
            microsecond=(stamp_ns % 1_000_000_000) // 1000
        )
        volume = finite_number(record.get("volume"))
        position = finite_number(record.get("open_interest"))
        if volume is not None and volume < 0:
            volume = None
        if position is not None and position < 0:
            position = None
        previous = ticks[-1] if ticks else None
        volume_delta = position_change = None
        if (
            previous is not None
            and previous_id is not None
            and identifier == previous_id + 1
            and stamp.date() == previous.time.date()
            and (stamp_ns - previous_ns) <= 60_000_000_000
            and volume is not None
            and previous.cumulative_volume is not None
            and volume >= previous.cumulative_volume
        ):
            volume_delta = volume - previous.cumulative_volume
            if position is not None and previous.open_interest is not None:
                position_change = position - previous.open_interest
        ticks.append(
            Tick(
                id=str(identifier),
                time=stamp,
                time_ns=str(stamp_ns),
                price=finite_number(record.get("last_price")),
                cumulative_volume=volume,
                open_interest=position,
                volume_delta=volume_delta,
                position_change=position_change,
            )
        )
        previous_id, previous_ns = identifier, stamp_ns
    return TickWindow(
        items=tuple(ticks[-200:]),
        source_time=ticks[-1].time if ticks else None,
        received_at=datetime.now(UTC),
    )
