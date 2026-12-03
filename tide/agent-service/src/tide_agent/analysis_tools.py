"""Typed tools for the existing read-only business research APIs."""

from datetime import date
from typing import Annotated, Literal

from langchain_core.tools import BaseTool, ToolException, tool
from pydantic import Field, JsonValue

from tide_agent.business import BusinessClient

Period = Literal["1m", "5m", "15m", "1h", "1d", "1w", "1mo", "1y"]
Symbol = Annotated[str, Field(min_length=1, max_length=160)]


def analysis_tools(business: BusinessClient) -> list[BaseTool]:
    # 学习入口：第 03 章。这里把模型参数翻译成已有业务查询，不重新实现指标算法。
    # 例如 compare_contracts -> /analytics/comparisons -> compare_windows，
    # 页面和 Agent 共用计算口径，缺值、共同时间范围等规则也由业务层统一处理。
    @tool
    async def get_indicator_catalog() -> JsonValue:
        """读取指标名称、参数约束、输出字段和初始化口径，查询自定义参数前使用。"""
        return await business.read("analytics/indicators", {})

    @tool
    async def query_indicators(
        symbol: Symbol,
        indicators: Annotated[
            list[dict[str, JsonValue]], Field(min_length=1, max_length=12)
        ],
        period: Period = "1d",
        limit: Annotated[int, Field(ge=1, le=1000)] = 100,
    ) -> JsonValue:
        """计算 MA/BOLL/MACD/RSI/VOLUME/OPEN_INTEREST。先查指标目录。
        indicators 示例 [{"id":"ma20","name":"MA","period":20}]。
        使用业务统一算法，保留初始化缺值及来源时间，不将空值替换为0。
        """
        return await business.query(
            "analytics/indicators/query",
            {
                "symbol": symbol,
                "period": period,
                "limit": limit,
                "indicators": list(indicators),
            },
        )

    @tool
    async def compare_contracts(
        symbols: Annotated[list[Symbol], Field(min_length=1, max_length=16)],
        period: Period = "1d",
        count: Annotated[int, Field(ge=1, le=1000)] = 20,
    ) -> JsonValue:
        """对比合约或汇总自选，按共同时间对齐，返回量价统计和原始样本。"""
        return await business.query(
            "analytics/comparisons",
            {
                "symbols": list(symbols),
                "period": period,
                "count": count,
            },
        )

    @tool
    async def calculate_spread(
        a: Symbol,
        b: Symbol,
        period: Period = "1d",
        count: Annotated[int, Field(ge=1, le=1000)] = 20,
    ) -> JsonValue:
        """计算同品种实际月份合约的跨期价差 A-B，统一时间与报价单位。"""
        return await business.query(
            "analytics/spreads",
            {
                "a": a,
                "b": b,
                "period": period,
                "count": count,
            },
        )

    @tool
    async def get_term_structure(
        product: Annotated[
            str, Field(pattern=r"^[A-Z]+\.[A-Za-z0-9]+$", max_length=80)
        ],
        basis: Literal["last", "settlement"] = "last",
        day: date | None = None,
    ) -> JsonValue:
        """读取当前挂牌月份的期限结构，如 product=SHFE.cu。
        last 为同次观察最新价，settlement 必须指定结算日。缺失/过期月份不拼成有效曲线。
        """
        body: dict[str, JsonValue] = {"product": product, "basis": basis}
        if basis == "settlement":
            if day is None:
                raise ToolException("结算价期限结构需要指定 day。")
            body["day"] = day.isoformat()
        return await business.query("research/term-structure", body)

    @tool
    async def get_settlements(symbol: Symbol, start: date, end: date) -> JsonValue:
        """查询包含起止日期的每日结算价，最大跨度366天；不是账户结算单。"""
        return await business.query(
            "research/query",
            {
                "kind": "settlement",
                "symbol": symbol,
                "start": start.isoformat(),
                "end": end.isoformat(),
            },
        )

    @tool
    async def get_member_ranking(
        symbol: Symbol,
        day: date,
        metric: Literal["volume", "long", "short"] = "volume",
    ) -> JsonValue:
        """查询合约会员成交量、多头或空头排名及增减，空结果保留无覆盖状态。"""
        return await business.query(
            "research/query",
            {
                "kind": "ranking",
                "symbol": symbol,
                "day": day.isoformat(),
                "metric": metric,
            },
        )

    @tool
    async def get_trading_calendar(
        month: Annotated[str, Field(pattern=r"^\d{4}-\d{2}$")],
    ) -> JsonValue:
        """查询指定月份交易日历，保留来源、覆盖范围和缓存时间。"""
        return await business.read("instruments/calendar", {"month": month})

    tools = [
        get_indicator_catalog,
        query_indicators,
        compare_contracts,
        calculate_spread,
        get_term_structure,
        get_settlements,
        get_member_ranking,
        get_trading_calendar,
    ]
    for item in tools:
        item.handle_tool_error = True
    return tools
