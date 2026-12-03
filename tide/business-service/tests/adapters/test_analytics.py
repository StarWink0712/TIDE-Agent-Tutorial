import asyncio
from datetime import UTC, datetime, timedelta

import pytest

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.analytics.service import compare_windows
from tide_business.modules.history.reader import read_windows
from tide_business.modules.history.schemas import Bar, BarResult


def window(symbol, prices):
    return BarResult(
        symbol=symbol,
        period="1d",
        status="ready",
        items=[
            Bar(
                time=datetime(2026, 11, 20, tzinfo=UTC) + timedelta(days=index),
                time_ns=str(index),
                open=price,
                high=price,
                low=price,
                close=price,
                volume=None,
                open_interest=None,
            )
            for index, price in enumerate(prices)
        ],
    )


def test_comparison_uses_common_valid_timestamps_and_keeps_unknown_totals():
    result = compare_windows(
        [window("A", [100, None, 110]), window("B", [200, 1000, 180])], 20
    )
    assert len(result.times) == 2
    assert result.rows[0].statistics.change_percent == 10
    assert result.rows[1].statistics.change_percent == -10
    assert result.rows[0].statistics.volume is None
    assert result.rows[0].statistics.position_change is None
    assert result.rows[1].statistics.high == 200


def test_zero_base_and_insufficient_overlap():
    result = compare_windows([window("A", [0, 1])], 0)
    assert result.rows[0].statistics.change_percent is None
    assert result.rows[0].statistics.amplitude is None
    with pytest.raises(BusinessError, match="不足"):
        compare_windows([window("A", [1, None]), window("B", [None, 2])], 0)


def test_batch_read_releases_previous_owners_when_one_subscription_fails():
    class Worker(MarketWorker):
        def __init__(self):
            super().__init__()
            self.owners = set()

        def subscribe_bars(self, owner, symbol, period):
            if symbol == "B":
                raise BusinessError("BARS_UNAVAILABLE", "无法取得数据。")
            self.owners.add(owner)

        def unsubscribe_bars(self, owner):
            self.owners.remove(owner)

    worker = Worker()
    with pytest.raises(BusinessError):
        asyncio.run(read_windows(worker, ["A", "B"], "1d", 1000))
    assert not worker.owners
