from tide_business.errors import BusinessError
from tide_business.modules.analytics.spread_schemas import SpreadPoint, SpreadResult
from tide_business.modules.history.schemas import BarResult
from tide_business.modules.instruments.schemas import Instrument, QuoteUnit


def spread_unit(a: Instrument, b: Instrument) -> QuoteUnit:
    if a.symbol == b.symbol:
        raise BusinessError("INVALID_SPREAD", "请选择两个不同的月份合约。", 422)
    if a.instrument_class != "FUTURE" or b.instrument_class != "FUTURE":
        raise BusinessError("INVALID_SPREAD", "价差只支持实际月份合约。", 422)
    if (a.exchange_id, a.product_id) != (b.exchange_id, b.product_id):
        raise BusinessError("INVALID_SPREAD", "请选择同一品种的合约。", 422)
    if a.quote_unit is None or b.quote_unit is None:
        raise BusinessError("QUOTE_UNIT_UNKNOWN", "尚未取得合约报价单位。", 422)
    if a.quote_unit != b.quote_unit:
        raise BusinessError("INVALID_SPREAD", "两腿报价口径不一致。", 422)
    return a.quote_unit


def calculate_spread(
    a: BarResult, b: BarResult, unit: QuoteUnit, count: int
) -> SpreadResult:
    left, right = (
        {
            bar.time: bar
            for bar in window.items
            if all(
                value is not None for value in (bar.open, bar.high, bar.low, bar.close)
            )
        }
        for window in (a, b)
    )
    times = sorted(left.keys() & right.keys())
    if count:
        times = times[-count:]
    if len(times) < 2:
        raise BusinessError(
            "INSUFFICIENT_COMMON_SAMPLES", "共同时间范围内不足 2 根有效样本。", 422
        )
    points = []
    for stamp in times:
        first, second = left[stamp].close, right[stamp].close
        assert first is not None and second is not None
        points.append(SpreadPoint(time=stamp, value=first - second))
    return SpreadResult(
        period=a.period,
        quote_unit=unit,
        a=a.model_copy(update={"items": [left[t] for t in times], "has_more": False}),
        b=b.model_copy(update={"items": [right[t] for t in times], "has_more": False}),
        points=points,
    )
