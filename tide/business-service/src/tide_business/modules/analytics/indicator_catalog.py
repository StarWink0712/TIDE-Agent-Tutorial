from tide_business.modules.analytics.indicator_schemas import (
    IndicatorCatalog,
    IndicatorDefinition,
    ParameterDefinition,
)


def window(default: int) -> ParameterDefinition:
    return ParameterDefinition(default=default, minimum=2, maximum=60, step=1)


CATALOG = IndicatorCatalog(
    items=(
        IndicatorDefinition(
            name="MA",
            parameters={"period": window(20)},
            outputs=("ma",),
            initialization="完整 N 根收盘价窗口后输出均值",
        ),
        IndicatorDefinition(
            name="BOLL",
            parameters={
                "period": window(20),
                "multiplier": ParameterDefinition(
                    default=2, minimum=0.5, maximum=5, step=0.5
                ),
            },
            outputs=("middle", "upper", "lower"),
            initialization="完整 N 根窗口；总体标准差",
        ),
        IndicatorDefinition(
            name="MACD",
            parameters={"fast": window(12), "slow": window(26), "signal": window(9)},
            outputs=("dif", "dea", "histogram"),
            initialization="EMA 以首个收盘价初始化；柱值 2*(DIF-DEA)；fast < slow",
        ),
        IndicatorDefinition(
            name="RSI",
            parameters={"period": window(14)},
            outputs=("rsi",),
            initialization="N 次变化的均值初始化，再用 Wilder 平滑；横盘返回 50",
        ),
        IndicatorDefinition(
            name="VOLUME",
            parameters={},
            outputs=("volume",),
            initialization="原始逐根成交量",
        ),
        IndicatorDefinition(
            name="OPEN_INTEREST",
            parameters={},
            outputs=("open_interest",),
            initialization="原始逐根末持仓量",
        ),
    )
)
