# 学习入口：第 03 章；调用方是本模块 router，Agent 经 analysis_tools.py 复用此处。
# 这里做确定性的业务计算，不调用大模型。模型负责选择分析目标和解释结果，
# 时间对齐、收益变化等计算应能单独测试，不能每次让模型临时编一种口径。
from tide_business.errors import BusinessError
from tide_business.modules.analytics.schemas import (
    ComparisonResult,
    ComparisonRow,
    SeriesStatistics,
)
from tide_business.modules.history.schemas import BarResult


def compare_windows(windows: list[BarResult], count: int) -> ComparisonResult:
    # 先取有效 OHLC 的共同时间点，再比较。不同合约缺失样本时，
    # 直接各取最后 N 根可能比较了不同日期，结果看似精确却没有可比性。
    by_time = [
        {
            bar.time: bar
            for bar in window.items
            if all(
                value is not None for value in (bar.open, bar.high, bar.low, bar.close)
            )
        }
        for window in windows
    ]
    common = sorted(
        set(by_time[0]).intersection(*(set(series) for series in by_time[1:]))
    )
    times = common[-count:] if count else common
    if len(times) < 2:
        raise BusinessError(
            "INSUFFICIENT_COMMON_SAMPLES", "共同时间范围内不足 2 根有效样本。", 422
        )
    rows = []
    for window, series in zip(windows, by_time, strict=True):
        bars = [series[stamp] for stamp in times]
        first, last = bars[0], bars[-1]
        # OHLC completeness was checked when constructing the shared time index.
        assert first.close is not None and last.close is not None
        high = max(bar.high for bar in bars if bar.high is not None)
        low = min(bar.low for bar in bars if bar.low is not None)
        volumes = [bar.volume for bar in bars if bar.volume is not None]
        rows.append(
            ComparisonRow(
                bars=window.model_copy(update={"items": bars, "has_more": False}),
                statistics=SeriesStatistics(
                    high=high,
                    low=low,
                    change_percent=(last.close - first.close) / first.close * 100
                    if first.close != 0
                    else None,
                    amplitude=(high - low) / first.close * 100
                    if first.close != 0
                    else None,
                    volume=sum(volumes) if len(volumes) == len(bars) else None,
                    position_change=last.open_interest - first.open_interest
                    if last.open_interest is not None
                    and first.open_interest is not None
                    else None,
                ),
            )
        )
    return ComparisonResult(period=windows[0].period, times=times, rows=rows)
