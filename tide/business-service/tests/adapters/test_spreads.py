from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from tide_business.adapters.tqsdk.client import instrument_from_record
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.analytics.spreads import calculate_spread, spread_unit
from tide_business.modules.history.schemas import Bar, BarResult
from tide_business.modules.instruments.schemas import Catalog
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def instrument(symbol="SHFE.cu2701", **changes):
    return instrument_from_record(
        {
            "instrument_id": symbol,
            "instrument_name": "沪铜",
            "exchange_id": "SHFE",
            "product_id": "cu",
            "ins_class": "FUTURE",
            "volume_multiple": 5,
            **changes,
        }
    )


def window(symbol, values):
    return BarResult(
        symbol=symbol,
        period="1d",
        status="ready",
        items=[
            Bar(
                time=datetime(2026, 11, 20, tzinfo=UTC) + timedelta(days=index),
                time_ns=str(index),
                open=price,
                high=price,
                low=price,
                close=price,
                volume=None,
                open_interest=None,
            )
            for index, price in enumerate(values)
        ],
    )


def test_units_come_from_reviewed_specifications_and_require_matching_multiplier():
    unit = instrument().quote_unit
    assert unit.label == "元/吨"
    assert unit.source_url.endswith("/cu_f/")
    assert str(unit.reviewed_on) == "2026-12-02"
    assert instrument(volume_multiple=10).quote_unit is None
    assert instrument(product_id="new").quote_unit is None
    assert instrument(exchange_id="INE").quote_unit is None
    assert instrument(ins_class="CONT").quote_unit is None
    assert instrument(product_id="au", volume_multiple=1000).quote_unit.label == "元/克"
    assert instrument(product_id="ag", volume_multiple=15).quote_unit.label == "元/千克"
    assert "不含税" in instrument(product_id="fu", volume_multiple=10).quote_unit.label


def test_ine_specs_preserve_tax_point_and_unknown_publication_date():
    crude = instrument(
        "INE.sc2701", exchange_id="INE", product_id="sc", volume_multiple=1000
    )
    assert crude.quote_unit.label == "元/桶（不含税）"
    assert crude.quote_unit.published_on is None
    assert crude.quote_unit.source_url.endswith("/sc_f/")
    shipping = instrument(
        "INE.ec2702", exchange_id="INE", product_id="ec", volume_multiple=50
    )
    assert shipping.quote_unit.label == "指数点"
    for product, multiplier in (("lu", 10), ("nr", 10), ("bc", 5)):
        assert (
            instrument(
                exchange_id="INE", product_id=product, volume_multiple=multiplier
            ).quote_unit.label
            == "元/吨（不含税）"
        )
        assert (
            instrument(
                exchange_id="SHFE", product_id=product, volume_multiple=multiplier
            ).quote_unit
            is None
        )


def test_cffex_equity_futures_use_index_points_not_currency_units():
    for product, multiplier in (("IF", 300), ("IH", 300), ("IC", 200), ("IM", 200)):
        result = instrument(
            exchange_id="CFFEX", product_id=product, volume_multiple=multiplier
        )
        assert result.quote_unit.label == "指数点"
        assert result.quote_unit.source_url.startswith("http://www.cffex.com.cn/cn/")
        assert result.quote_unit.published_on is None
    assert (
        instrument(exchange_id="CFFEX", product_id="IF", volume_multiple=200).quote_unit
        is None
    )


def test_treasury_unit_requires_multiplier_matching_nominal_face_value():
    for product, multiplier in (
        ("TS", 20000),
        ("TF", 10000),
        ("T", 10000),
        ("TL", 10000),
    ):
        result = instrument(
            exchange_id="CFFEX", product_id=product, volume_multiple=multiplier
        )
        assert result.quote_unit.label == "元/百元面值（净价）"
        assert (
            instrument(
                exchange_id="CFFEX",
                product_id=product,
                volume_multiple=multiplier * 100,
            ).quote_unit
            is None
        )


@pytest.mark.parametrize(
    "other",
    [
        instrument(),
        instrument("B", ins_class="CONT"),
        instrument("B", product_id="al"),
        instrument("B", exchange_id="INE"),
        instrument("B", volume_multiple=None),
    ],
)
def test_spread_rejects_incompatible_or_unknown_legs(other):
    with pytest.raises(BusinessError):
        spread_unit(instrument(), other)


def test_spread_aligns_complete_samples_preserves_missing_volume_and_leg_order():
    a, b = window("A", [100, None, 105, 108]), window("B", [110, 109, 102, 100])
    unit = instrument().quote_unit
    result = calculate_spread(a, b, unit, 2)
    assert [point.value for point in result.points] == [3, 8]
    assert result.a.items[0].volume is None
    assert result.a.items[-1].open_interest is None
    assert not result.a.has_more
    assert [point.value for point in calculate_spread(b, a, unit, 2).points] == [-3, -8]
    assert len(calculate_spread(a, b, unit, 0).points) == 3
    with pytest.raises(BusinessError, match="不足"):
        calculate_spread(window("A", [100, None]), window("B", [None, 100]), unit, 0)
    incomplete = a.model_copy(
        update={"items": [bar.model_copy(update={"open": None}) for bar in a.items]}
    )
    with pytest.raises(BusinessError, match="不足"):
        calculate_spread(incomplete, b, unit, 0)


def test_spread_api_auth_contract_units_and_window_release(tmp_path):
    class Worker(MarketWorker):
        def __init__(self):
            super().__init__()
            self.owners = set()

        def catalog(self):
            return Catalog(
                items=(instrument(), instrument("SHFE.cu2702")),
                updated_at=datetime.now(UTC),
                catalog_version="test",
            )

        def subscribe_bars(self, owner, symbol, period):
            self.owners.add(owner)

        def unsubscribe_bars(self, owner):
            self.owners.remove(owner)

        def read_bars(self, symbol, period, limit, before=None):
            return window(symbol, [100, 102] if symbol.endswith("01") else [101, 103])

    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        client.headers["Origin"] = settings.origin
        body = {"a": "SHFE.cu2701", "b": "SHFE.cu2702", "period": "1d", "count": 20}
        assert client.post("/api/v1/analytics/spreads", json=body).status_code == 401
        client.post("/api/v1/session", json={"token": access.issue_bootstrap()})
        assert client.post("/api/v1/analytics/spreads", json=body).status_code == 503
        worker = Worker()
        app.state.runtime.data_connection.worker = worker
        result = client.post("/api/v1/analytics/spreads", json=body)
        assert result.status_code == 200, result.text
        assert result.json()["points"][0]["value"] == -1
        assert result.json()["quote_unit"]["label"] == "元/吨"
        assert not worker.owners
        for patch in (
            {"b": body["a"]},
            {"period": "unknown"},
            {"count": 1001},
            {"count": True},
        ):
            assert (
                client.post(
                    "/api/v1/analytics/spreads", json={**body, **patch}
                ).status_code
                == 422
            )
        assert (
            client.post(
                "/api/v1/analytics/spreads", json={**body, "b": "unknown"}
            ).status_code
            == 404
        )
        assert not worker.owners
