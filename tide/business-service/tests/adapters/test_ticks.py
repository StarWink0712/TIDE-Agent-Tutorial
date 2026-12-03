from datetime import datetime

import pytest

from tide_business.adapters.tqsdk.ticks import ticks_from_records
from tide_business.adapters.tqsdk.windows import WindowRegistry
from tide_business.errors import BusinessError


def row(identifier, time="2026-12-02T09:00:00+08:00", volume=100, position=50):
    return {
        "id": identifier,
        "datetime": float(
            int(datetime.fromisoformat(time).timestamp() * 1_000_000_000)
        ),
        "last_price": 81000.0,
        "volume": volume,
        "open_interest": position,
    }


def test_tick_ids_distinguish_equal_timestamps_and_first_delta_is_missing():
    window = ticks_from_records([row(1), row(2, volume=120, position=47)])
    assert window.items[0].time == window.items[1].time
    assert window.items[0].id != window.items[1].id
    assert window.items[0].volume_delta is None
    assert window.items[1].volume_delta == 20
    assert window.items[1].position_change == -3
    assert isinstance(window.items[0].time_ns, str)


@pytest.mark.parametrize(
    "next_row",
    [
        row(3, volume=110),
        row(2, volume=20),
        row(2, time="2026-12-02T09:01:01+08:00", volume=110),
        row(2, time="2026-12-03T09:00:00+08:00", volume=1000),
    ],
)
def test_reset_missing_tick_long_gap_and_next_day_have_no_difference(next_row):
    result = ticks_from_records([row(1), next_row])
    assert result.items[1].volume_delta is None
    assert result.items[1].position_change is None


def test_missing_values_window_predecessor_and_invalid_order():
    missing = {
        **row(1),
        "last_price": float("nan"),
        "volume": float("nan"),
        "open_interest": -1,
    }
    result = ticks_from_records([missing])
    assert result.items[0].price is None
    assert result.items[0].cumulative_volume is None
    assert result.items[0].open_interest is None
    window = ticks_from_records([row(index, volume=index) for index in range(201)])
    assert len(window.items) == 200
    assert window.items[0].volume_delta == 1
    with pytest.raises(BusinessError, match="顺序"):
        ticks_from_records([row(2), row(1)])


def test_tick_registry_retains_session_limit_after_consumer_release():
    registry = WindowRegistry(limit=16, label="Tick", limit_code="TICK_LIMIT")
    for index in range(16):
        registry.subscribe("pane", str(index))
        registry.take_new()
        registry.unsubscribe("pane")
    with pytest.raises(BusinessError) as failure:
        registry.subscribe("pane", "17")
    assert failure.value.code == "TICK_LIMIT"
    registry.reset()
    registry.subscribe("pane", "17")
