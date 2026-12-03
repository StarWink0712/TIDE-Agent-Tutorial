"""Normalize quotes on the SDK thread; missing values stay missing."""

from datetime import datetime
from zoneinfo import ZoneInfo

from tide_business.adapters.tqsdk.client import finite_number
from tide_business.modules.market.schemas import DepthLevel, QuoteSnapshot


def quote_from_record(symbol: str, value: dict[str, object]) -> QuoteSnapshot:
    raw_time = value.get("datetime")
    if not isinstance(raw_time, str) or not raw_time:
        return QuoteSnapshot(symbol=symbol)
    updated = datetime.fromisoformat(raw_time)
    if updated.tzinfo is None:
        updated = updated.replace(tzinfo=ZoneInfo("Asia/Shanghai"))
    price = finite_number(value.get("last_price"))
    settlement = finite_number(value.get("pre_settlement"))
    position = finite_number(value.get("open_interest"))
    previous_position = finite_number(value.get("pre_open_interest"))
    amount = (
        price - settlement if price is not None and settlement is not None else None
    )

    def levels(side: str) -> tuple[DepthLevel, ...]:
        result = []
        for level in range(1, 6):
            level_price = finite_number(value.get(f"{side}_price{level}"))
            volume = finite_number(value.get(f"{side}_volume{level}"))
            if level_price is not None and volume is not None and volume >= 0:
                result.append(DepthLevel(level=level, price=level_price, volume=volume))
        return tuple(result)

    return QuoteSnapshot(
        symbol=symbol,
        updated_at=updated,
        last_price=price,
        pre_settlement=settlement,
        change_amount=amount,
        change=amount / settlement * 100
        if amount is not None and settlement is not None and settlement != 0
        else None,
        open=finite_number(value.get("open")),
        high=finite_number(value.get("highest")),
        low=finite_number(value.get("lowest")),
        upper_limit=finite_number(value.get("upper_limit")),
        lower_limit=finite_number(value.get("lower_limit")),
        volume=finite_number(value.get("volume")),
        open_interest=position,
        position_change=position - previous_position
        if position is not None and previous_position is not None
        else None,
        asks=levels("ask"),
        bids=levels("bid"),
    )
