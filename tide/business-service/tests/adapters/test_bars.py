from datetime import datetime

import pytest

from tide_business.adapters.tqsdk.bars import bars_from_records
from tide_business.adapters.tqsdk.windows import WindowRegistry
from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import WindowKey
from tide_business.modules.history.service import select_bars


def row(day, identifier=1, price=10):
    stamp = datetime.fromisoformat(f"{day}T00:00:00+08:00")
    return {
        "datetime": float(int(stamp.timestamp()) * 1_000_000_000),
        "id": float(identifier),
        "open": price,
        "high": price + 2,
        "low": price - 1,
        "close": price + 1,
        "volume": 100,
        "close_oi": 200,
    }


def test_sdk_float_timestamps_keep_daily_labels_and_unfinished_tail():
    window = bars_from_records(
        [{"datetime": 0, "id": -1}, row("2026-11-30"), row("2026-12-01", 2)], 86400
    )
    assert len(window.items) == 2
    assert str(window.items[0].trading_day) == "2026-11-30"
    assert window.items[0].closed is True
    assert window.items[-1].closed is None
    assert window.items[0].time_ns.isdigit()
    assert window.earlier_available


def test_calendar_periods_use_daily_labels_across_month_and_year():
    window = bars_from_records(
        [row("2025-12-31", 0), row("2026-01-05", 1, 20), row("2026-01-06", 2, 30)],
        86400,
    )
    monthly = select_bars("SHFE.cu2701", "1mo", window, 300)
    assert [str(bar.time.date()) for bar in monthly.items] == [
        "2025-12-01",
        "2026-01-01",
    ]
    assert monthly.items[1].open == 20 and monthly.items[1].close == 31
    assert monthly.items[1].volume == 200
    assert monthly.items[1].source_count == 2
    assert monthly.items[1].closed is None
    assert monthly.coverage_complete is None
    yearly = select_bars("SHFE.cu2701", "1y", window, 300)
    assert [str(bar.time.date()) for bar in yearly.items] == [
        "2025-01-01",
        "2026-01-01",
    ]


def test_night_minutes_are_not_assigned_a_natural_day_as_trading_day():
    night = row("2026-11-27")
    night["datetime"] += 21 * 3600 * 1_000_000_000
    window = bars_from_records([night], 60)
    assert window.items[0].trading_day is None
    with pytest.raises(BusinessError, match="缺少交易日"):
        select_bars("SHFE.cu2701", "1mo", window, 300)


def test_history_bound_is_exclusive_and_window_limit_is_not_end_of_history():
    window = bars_from_records(
        [row("2026-11-27"), row("2026-11-30", 2), row("2026-12-01", 3)], 86400
    )
    result = select_bars("SHFE.cu2701", "1d", window, 1, window.items[-1].time)
    assert result.items == [window.items[1]]
    assert result.has_more and not result.history_limit_reached
    earliest = select_bars("SHFE.cu2701", "1d", window, 10, window.items[1].time)
    assert not earliest.has_more and earliest.history_limit_reached


def test_missing_ohlc_and_volume_are_not_repaired_with_zero():
    missing = row("2026-12-01")
    missing["high"] = float("nan")
    missing["volume"] = float("nan")
    window = bars_from_records([missing], 86400)
    result = select_bars("SHFE.cu2701", "1mo", window, 300)
    assert result.partial
    assert result.items[0].high is None and result.items[0].volume is None


def test_registry_shares_period_keys_and_bounds_cumulative_resources():
    registry = WindowRegistry()
    key = WindowKey("SHFE.cu2701", 86400)
    registry.subscribe("daily", key)
    registry.subscribe("monthly", key)
    assert registry.take_new() == {key}
    registry.unsubscribe("daily")
    assert not registry.take_new()
    for index in range(31):
        registry.subscribe(str(index), WindowKey(f"symbol{index}", 60))
    registry.take_new()
    with pytest.raises(BusinessError, match="上限"):
        registry.subscribe("extra", WindowKey("extra", 60))
    registry.reset()
    registry.subscribe("extra", WindowKey("extra", 60))
