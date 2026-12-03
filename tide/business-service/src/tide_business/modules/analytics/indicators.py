"""Window-local formulas shared with the existing desktop chart conventions."""

import math

from tide_business.modules.analytics.indicator_schemas import (
    BollRequest,
    Indicator,
    IndicatorPoint,
    IndicatorResult,
    IndicatorSeries,
    MacdRequest,
    MaRequest,
    RawRequest,
    Reason,
    RsiRequest,
)
from tide_business.modules.history.schemas import BarResult


def rolling(
    values: list[float | None], period: int, multiplier: float = 0
) -> tuple[dict[str, list[float | None]], list[Reason | None]]:
    output: dict[str, list[float | None]] = {"middle": [], "upper": [], "lower": []}
    reasons: list[Reason | None] = []
    for index in range(len(values)):
        sample = values[max(0, index - period + 1) : index + 1]
        valid = [item for item in sample if item is not None]
        reason: Reason | None = (
            "missing_source"
            if len(valid) != len(sample)
            else "insufficient_history"
            if len(sample) < period
            else None
        )
        reasons.append(reason)
        if reason is not None:
            for column in output.values():
                column.append(None)
            continue
        mean = sum(valid) / period
        spread = (
            math.sqrt(sum((item - mean) ** 2 for item in valid) / period) * multiplier
        )
        output["middle"].append(mean)
        output["upper"].append(mean + spread)
        output["lower"].append(mean - spread)
    return output, reasons


def recursive(
    values: list[float | None], request: MacdRequest | RsiRequest
) -> tuple[dict[str, list[float | None]], list[Reason | None], list[int]]:
    output: dict[str, list[float | None]] = {
        key: []
        for key in (
            ("dif", "dea", "histogram")
            if isinstance(request, MacdRequest)
            else ("rsi",)
        )
    }
    reasons: list[Reason | None] = []
    resets: list[int] = []
    previous: float | None = None
    fast = slow = signal = gain = loss = 0.0
    changes = 0
    for index, close in enumerate(values):
        reason: Reason | None = None
        if close is None:
            previous = None
            for column in output.values():
                column.append(None)
            reasons.append("missing_source")
            continue
        if previous is None:
            resets.append(index)
            fast = slow = close
            signal = gain = loss = 0.0
            changes = 0
        if isinstance(request, MacdRequest):
            fast += 2 / (request.fast + 1) * (close - fast)
            slow += 2 / (request.slow + 1) * (close - slow)
            dif = fast - slow
            signal += 2 / (request.signal + 1) * (dif - signal)
            output["dif"].append(dif)
            output["dea"].append(signal)
            output["histogram"].append(2 * (dif - signal))
        else:
            if previous is not None:
                changes += 1
                change = close - previous
                up, down = max(change, 0), max(-change, 0)
                if changes <= request.period:
                    gain += up / request.period
                    loss += down / request.period
                else:
                    gain = (gain * (request.period - 1) + up) / request.period
                    loss = (loss * (request.period - 1) + down) / request.period
            if changes < request.period:
                reason = "insufficient_history"
                output["rsi"].append(None)
            else:
                output["rsi"].append(
                    50 if gain + loss == 0 else 100 * gain / (gain + loss)
                )
        previous = close
        reasons.append(reason)
    return output, reasons, resets


def calculate_indicators(
    window: BarResult, requests: list[Indicator]
) -> IndicatorResult:
    series: list[IndicatorSeries] = []
    closes = [bar.close for bar in window.items]
    for request in requests:
        parameters: dict[str, int | float] = {}
        resets: list[int] = []
        if isinstance(request, (MaRequest, BollRequest)):
            parameters["period"] = request.period
            multiplier = request.multiplier if isinstance(request, BollRequest) else 0
            values, reasons = rolling(closes, request.period, multiplier)
            if isinstance(request, MaRequest):
                values = {"ma": values["middle"]}
            else:
                parameters["multiplier"] = multiplier
        elif isinstance(request, (MacdRequest, RsiRequest)):
            values, reasons, resets = recursive(closes, request)
            parameters = (
                {"fast": request.fast, "slow": request.slow, "signal": request.signal}
                if isinstance(request, MacdRequest)
                else {"period": request.period}
            )
        else:
            assert isinstance(request, RawRequest)
            key = "volume" if request.name == "VOLUME" else "open_interest"
            raw = [
                bar.volume if key == "volume" else bar.open_interest
                for bar in window.items
            ]
            values = {key: raw}
            reasons = ["missing_source" if value is None else None for value in raw]
        for output, numbers in values.items():
            series.append(
                IndicatorSeries(
                    id=request.id,
                    name=request.name,
                    parameters=parameters,
                    output=output,
                    reset_times=[window.items[index].time for index in resets],
                    points=[
                        IndicatorPoint(
                            time=bar.time,
                            time_ns=bar.time_ns,
                            closed=bar.closed,
                            value=value,
                            reason=reason,
                        )
                        for bar, value, reason in zip(
                            window.items, numbers, reasons, strict=True
                        )
                    ],
                )
            )
    return IndicatorResult(
        symbol=window.symbol,
        period=window.period,
        input_start=window.items[0].time if window.items else None,
        input_end=window.items[-1].time if window.items else None,
        input_count=len(window.items),
        source_time=window.source_time,
        received_at=window.received_at,
        partial=window.partial,
        history_limit_reached=window.history_limit_reached,
        series=series,
    )
