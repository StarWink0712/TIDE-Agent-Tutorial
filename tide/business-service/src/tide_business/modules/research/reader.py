import asyncio

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.research.schemas import ResearchQuery, ResearchResult


async def read_research(worker: MarketWorker, query: ResearchQuery) -> ResearchResult:
    future = worker.query_research(query)
    try:
        return await asyncio.wait_for(asyncio.wrap_future(future), timeout=35)
    except TimeoutError:
        raise BusinessError(
            "UPSTREAM_TIMEOUT", "研究数据查询超时，请稍后重试。", 504
        ) from None
