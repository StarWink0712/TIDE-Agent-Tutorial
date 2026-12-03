import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from pydantic import TypeAdapter, ValidationError

from tide_business.modules.analytics.indicator_catalog import CATALOG
from tide_business.modules.analytics.indicator_schemas import Indicator, IndicatorQuery
from tide_business.modules.analytics.indicators import calculate_indicators
from tide_business.modules.history.schemas import Bar, BarResult

fixture = json.loads(
    (Path(__file__).parents[1] / "fixtures/indicators-v1.json").read_text()
)
adapter = TypeAdapter(Indicator)


def window(closes):
    return BarResult(
        symbol="SHFE.cu2701",
        period="1d",
        status="ready",
        partial=any(value is None for value in closes),
        items=[
            Bar(
                time=datetime(2026, 11, 20, tzinfo=UTC) + timedelta(days=index),
                time_ns=str(index),
                open=close,
                high=close,
                low=close,
                close=close,
                volume=None,
                open_interest=100,
                closed=True if index < len(closes) - 1 else None,
            )
            for index, close in enumerate(closes)
        ],
    )


@pytest.mark.parametrize(
    "case", fixture["cases"], ids=lambda case: case["request"]["id"]
)
def test_same_fixture_as_frontend(case):
    result = calculate_indicators(
        window(case["closes"]), [adapter.validate_python(case["request"])]
    )
    assert result.version == fixture["version"]
    for series in result.series:
        for point, expected in zip(
            series.points, case["expected"][series.output], strict=True
        ):
            if expected is None:
                assert point.value is None
                assert point.reason == "insufficient_history"
            else:
                assert point.value == pytest.approx(expected, abs=1e-10)
                assert point.reason is None
        assert series.points[-1].closed is None


def test_missing_source_resets_recursive_series_and_raw_fields_stay_missing():
    requests = [
        adapter.validate_python(value)
        for value in [
            {"id": "ma", "name": "MA", "period": 2},
            {"id": "macd", "name": "MACD", "fast": 2, "slow": 3, "signal": 2},
            {"id": "rsi", "name": "RSI", "period": 2},
            {"id": "volume", "name": "VOLUME"},
            {"id": "oi", "name": "OPEN_INTEREST"},
        ]
    ]
    result = calculate_indicators(window([1, 2, None, 5, 5, 5]), requests)
    by_output = {series.output: series for series in result.series}
    assert by_output["ma"].points[3].reason == "missing_source"
    assert by_output["dif"].points[2].reason == "missing_source"
    assert by_output["dif"].points[3].value == 0
    assert len(by_output["dif"].reset_times) == 2
    assert [point.value for point in by_output["rsi"].points] == [
        None,
        None,
        None,
        None,
        None,
        50,
    ]
    assert all(point.value is None for point in by_output["volume"].points)
    assert all(point.value == 100 for point in by_output["open_interest"].points)


def test_catalog_defaults_are_valid_and_unknown_code_is_rejected():
    for definition in CATALOG.items:
        values = {
            key: int(parameter.default) if parameter.step == 1 else parameter.default
            for key, parameter in definition.parameters.items()
        }
        adapter.validate_python(
            {"id": definition.name, "name": definition.name, **values}
        )
    for request in [
        {"id": "x", "name": "MACD", "fast": 30, "slow": 20},
        {"id": "x", "name": "BOLL", "multiplier": 1.2},
        {"id": "x", "name": "MA", "period": True},
        {"id": "x", "name": "MA", "period": 61},
        {"id": "x", "name": "MA", "formula": "print(1)"},
        {"id": "x", "name": "PYTHON"},
    ]:
        with pytest.raises(ValidationError):
            adapter.validate_python(request)
    with pytest.raises(ValidationError):
        IndicatorQuery.model_validate(
            {
                "symbol": "SHFE.cu2701",
                "indicators": [{"id": "x", "name": "MA"}, {"id": "x", "name": "RSI"}],
            }
        )
