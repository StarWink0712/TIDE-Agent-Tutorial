import asyncio
import time
import uuid

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.market.tick_schemas import TickResult


async def read_tick_window(worker: MarketWorker, symbol: str, limit: int) -> TickResult:
    owner = uuid.uuid4().hex
    worker.subscribe_ticks(owner, symbol)
    try:
        deadline = time.monotonic() + 10
        while True:
            result = worker.read_ticks(symbol, limit)
            if result.status == "ready":
                return result
            if time.monotonic() >= deadline:
                raise BusinessError(
                    "UPSTREAM_TIMEOUT", "Tick 首批数据尚未到达，请稍后重试。", 504
                )
            await asyncio.sleep(0.05)
    finally:
        worker.unsubscribe_ticks(owner)
