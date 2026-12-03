import json

import httpx
import pytest

from tide_agent.analysis_tools import analysis_tools
from tide_agent.business import BusinessClient


@pytest.mark.parametrize(
    ("name", "arguments", "method", "path", "body"),
    [
        ("get_indicator_catalog", {}, "GET", "analytics/indicators", None),
        (
            "query_indicators",
            {
                "symbol": "SHFE.cu2701",
                "indicators": [{"id": "ma", "name": "MA", "period": 20}],
            },
            "POST",
            "analytics/indicators/query",
            {
                "symbol": "SHFE.cu2701",
                "period": "1d",
                "limit": 100,
                "indicators": [{"id": "ma", "name": "MA", "period": 20}],
            },
        ),
        (
            "compare_contracts",
            {"symbols": ["SHFE.cu2701", "SHFE.cu2702"]},
            "POST",
            "analytics/comparisons",
            {"symbols": ["SHFE.cu2701", "SHFE.cu2702"], "period": "1d", "count": 20},
        ),
        (
            "calculate_spread",
            {"a": "SHFE.cu2701", "b": "SHFE.cu2702"},
            "POST",
            "analytics/spreads",
            {"a": "SHFE.cu2701", "b": "SHFE.cu2702", "period": "1d", "count": 20},
        ),
        (
            "get_term_structure",
            {"product": "SHFE.cu", "basis": "settlement", "day": "2026-12-02"},
            "POST",
            "research/term-structure",
            {"product": "SHFE.cu", "basis": "settlement", "day": "2026-12-02"},
        ),
        (
            "get_settlements",
            {"symbol": "SHFE.cu2701", "start": "2026-12-01", "end": "2026-12-02"},
            "POST",
            "research/query",
            {
                "kind": "settlement",
                "symbol": "SHFE.cu2701",
                "start": "2026-12-01",
                "end": "2026-12-02",
            },
        ),
        (
            "get_member_ranking",
            {"symbol": "SHFE.cu2701", "day": "2026-12-02", "metric": "long"},
            "POST",
            "research/query",
            {
                "kind": "ranking",
                "symbol": "SHFE.cu2701",
                "day": "2026-12-02",
                "metric": "long",
            },
        ),
        (
            "get_trading_calendar",
            {"month": "2026-12"},
            "GET",
            "instruments/calendar",
            None,
        ),
    ],
)
async def test_business_tool_contracts_preserve_metadata(
    monkeypatch, name, arguments, method, path, body
):
    seen = []
    result = {"source": "TqSdk", "partial": True, "value": None}

    def handle(request):
        seen.append(request)
        return httpx.Response(200, json=result)

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(transport=httpx.MockTransport(handle), **kwargs),
    )
    tools = {
        tool.name: tool for tool in analysis_tools(BusinessClient(8765, "internal"))
    }
    assert await tools[name].ainvoke(arguments) == result
    assert seen[0].method == method
    assert seen[0].url.path == f"/api/v1/{path}"
    assert seen[0].headers["Authorization"] == "Bearer internal"
    if body:
        assert json.loads(seen[0].content) == body
    if name == "get_trading_calendar":
        assert seen[0].url.params["month"] == "2026-12"


async def test_research_tool_errors_are_not_empty_success(monkeypatch):
    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(
            transport=httpx.MockTransport(
                lambda _: httpx.Response(
                    422, json={"error": {"message": "不同品种不能计算价差"}}
                )
            ),
            **kwargs,
        ),
    )
    tools = {
        tool.name: tool for tool in analysis_tools(BusinessClient(8765, "internal"))
    }
    assert "不同品种" in await tools["calculate_spread"].ainvoke(
        {"a": "SHFE.cu2701", "b": "SHFE.rb2701"}
    )
    assert "需要指定 day" in await tools["get_term_structure"].ainvoke(
        {"product": "SHFE.cu", "basis": "settlement"}
    )
