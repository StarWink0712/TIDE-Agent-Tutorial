"""Select a bounded SDK window and aggregate trading-day bars by calendar period."""

from datetime import datetime, time, timedelta

from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import Bar, BarResult, BarWindow, Period


def calendar_bars(items: tuple[Bar, ...], period: Period) -> list[Bar]:
    groups: dict[datetime, list[Bar]] = {}
    for item in items:
        day = item.trading_day
        if day is None:
            raise BusinessError(
                "CALENDAR_DATE_UNAVAILABLE", "日线缺少交易日，无法聚合该周期。"
            )
        if period == "1w":
            start = day - timedelta(days=day.weekday())
        elif period == "1mo":
            start = day.replace(day=1)
        else:
            start = day.replace(month=1, day=1)
        stamp = datetime.combine(start, time(), item.time.tzinfo)
        groups.setdefault(stamp, []).append(item)
    result = []
    for index, (stamp, group) in enumerate(groups.items()):
        highs = [bar.high for bar in group if bar.high is not None]
        lows = [bar.low for bar in group if bar.low is not None]
        volumes = [bar.volume for bar in group if bar.volume is not None]
        result.append(
            Bar(
                time=stamp,
                time_ns=str(int(stamp.timestamp()) * 1_000_000_000),
                open=group[0].open,
                close=group[-1].close,
                high=max(highs) if len(highs) == len(group) else None,
                low=min(lows) if len(lows) == len(group) else None,
                volume=sum(volumes) if len(volumes) == len(group) else None,
                open_interest=group[-1].open_interest,
                closed=True if index < len(groups) - 1 else None,
                source_count=len(group),
            )
        )
    return result


def select_bars(
    symbol: str,
    period: Period,
    window: BarWindow | None,
    limit: int,
    before: datetime | None = None,
) -> BarResult:
    """Return newest bars before an exclusive bound; coverage is not inferred."""
    if window is None:
        return BarResult(symbol=symbol, period=period, items=[], status="waiting")
    bars = (
        calendar_bars(window.items, period)
        if period in {"1w", "1mo", "1y"}
        else list(window.items)
    )
    if before is not None:
        bars = [bar for bar in bars if bar.time < before]
    selected = bars[-limit:]
    return BarResult(
        symbol=symbol,
        period=period,
        items=selected,
        status="ready",
        source_time=window.source_time,
        received_at=window.received_at,
        has_more=len(bars) > limit,
        history_limit_reached=len(bars) <= limit and window.earlier_available,
        partial=any(
            value is None
            for bar in selected
            for value in (
                bar.open,
                bar.high,
                bar.low,
                bar.close,
                bar.volume,
                bar.open_interest,
            )
        ),
    )
