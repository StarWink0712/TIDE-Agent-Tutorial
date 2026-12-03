"""Copy SDK sequence rows; daily timestamps label trading days, not night sessions."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from tide_business.adapters.tqsdk.client import finite_number
from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import Bar, BarWindow

CST = ZoneInfo("Asia/Shanghai")


def bars_from_records(records: list[dict[str, object]], duration: int) -> BarWindow:
    bars = []
    first_id: int | None = None
    for row in records:
        raw_time = finite_number(row.get("datetime"))
        identifier = finite_number(row.get("id"))
        if identifier is None or identifier < 0:
            continue
        if (
            raw_time is None
            or raw_time <= 0
            or not raw_time.is_integer()
        ):
            raise BusinessError("INVALID_UPSTREAM_DATA", "K 线来源时间无效。")
        raw_ns = int(raw_time)
        stamp = datetime.fromtimestamp(raw_ns // 1_000_000_000, CST).replace(
            microsecond=(raw_ns % 1_000_000_000) // 1000
        )
        if first_id is None:
            first_id = int(identifier)
        day = (
            stamp.date()
            if duration == 86400 and stamp.hour == stamp.minute == stamp.second == 0
            else None
        )
        bars.append(
            Bar(
                time=stamp,
                time_ns=str(raw_ns),
                trading_day=day,
                open=finite_number(row.get("open")),
                high=finite_number(row.get("high")),
                low=finite_number(row.get("low")),
                close=finite_number(row.get("close")),
                volume=finite_number(row.get("volume")),
                open_interest=finite_number(row.get("close_oi")),
            )
        )
    bars = [
        bar.model_copy(update={"closed": True}) if index < len(bars) - 1 else bar
        for index, bar in enumerate(bars)
    ]
    return BarWindow(
        items=tuple(bars),
        source_time=bars[-1].time if bars else None,
        received_at=datetime.now(UTC),
        earlier_available=first_id is not None and first_id > 0,
    )
