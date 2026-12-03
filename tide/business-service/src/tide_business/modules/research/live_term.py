import asyncio
import time
import uuid
from datetime import datetime

from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.errors import BusinessError
from tide_business.modules.instruments.schemas import Instrument
from tide_business.modules.market.schemas import QuotePacket
from tide_business.modules.research.live_term_schemas import (
    FUTURE_TOLERANCE,
    MAX_QUOTE_AGE,
    LiveTermPoint,
    LiveTermQuery,
    LiveTermResult,
    QuoteState,
)
from tide_business.modules.research.term import CST, term_instruments


def live_term_rows(
    instruments: list[Instrument],
    packet: QuotePacket,
    captured_at: datetime,
) -> list[LiveTermPoint]:
    quotes = {quote.symbol: quote for quote in packet.items}
    rows = []
    for item in instruments:
        quote = quotes.get(item.symbol)
        failure = packet.errors.get(item.symbol)
        state: QuoteState
        if failure is not None:
            state = "error"
        elif item.symbol in packet.pending:
            state = "waiting"
        elif quote is None or quote.last_price is None or quote.updated_at is None:
            state = "missing"
        else:
            age = (captured_at - quote.updated_at).total_seconds()
            if age < -FUTURE_TOLERANCE:
                state = "future"
            elif age > MAX_QUOTE_AGE:
                state = "stale"
            else:
                state = "ready"
        rows.append(
            LiveTermPoint(
                symbol=item.symbol,
                expiry=item.expires_at.astimezone(CST).date()
                if item.expires_at
                else None,
                price=quote.last_price if quote else None,
                quote_at=quote.updated_at if quote else None,
                state=state,
                error_code=failure.code if failure else None,
            )
        )
    return rows


async def query_live_term(worker: MarketWorker, query: LiveTermQuery) -> LiveTermResult:
    catalog = worker.catalog()
    instruments, unit = term_instruments(catalog, query.product)
    symbols = [item.symbol for item in instruments]
    owner = uuid.uuid4().hex
    worker.subscribe(owner, symbols)
    try:
        deadline = time.monotonic() + 2
        while True:
            packet, captured_at = worker.capture_quotes(symbols)
            if not packet.pending or time.monotonic() >= deadline:
                break
            await asyncio.sleep(0.05)
        if worker.catalog().catalog_version != catalog.catalog_version:
            raise BusinessError("CATALOG_CHANGED", "合约目录已更新，请重新查询。", 409)
        return LiveTermResult(
            product=query.product,
            captured_at=captured_at,
            quote_unit=unit,
            catalog_version=catalog.catalog_version,
            rows=live_term_rows(instruments, packet, captured_at),
        )
    finally:
        worker.unsubscribe(owner)
