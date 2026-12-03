import asyncio
import time
import uuid
from datetime import datetime

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import BarResult, Period


async def read_windows(
    worker: MarketWorker,
    symbols: list[str],
    period: Period,
    limit: int,
    before: datetime | None = None,
) -> list[BarResult]:
    owners: list[str] = []
    try:
        for symbol in symbols:
            owner = uuid.uuid4().hex
            worker.subscribe_bars(owner, symbol, period)
            owners.append(owner)
        deadline = time.monotonic() + 10
        while True:
            windows = [
                worker.read_bars(symbol, period, limit, before) for symbol in symbols
            ]
            if all(window.status == "ready" for window in windows):
                return windows
            if time.monotonic() >= deadline:
                raise BusinessError(
                    "UPSTREAM_TIMEOUT", "图表首批数据尚未到达，请稍后重试。", 504
                )
            await asyncio.sleep(0.05)
    finally:
        for owner in owners:
            worker.unsubscribe_bars(owner)
