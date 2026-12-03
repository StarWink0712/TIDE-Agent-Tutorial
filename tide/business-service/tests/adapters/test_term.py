import asyncio
from concurrent.futures import Future
from datetime import UTC, date, datetime

import pytest
from fastapi.testclient import TestClient

from tide_business.adapters.tqsdk.client import instrument_from_record
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.instruments.schemas import Catalog
from tide_business.modules.research.schemas import SettlementResult, SettlementRow
from tide_business.modules.research.term import query_term, term_instruments
from tide_business.modules.research.term_schemas import TermQuery
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def catalog(size=6):
    return Catalog(
        items=tuple(
            instrument_from_record(
                {
                    "instrument_id": f"SHFE.cu27{index + 1:02d}",
                    "instrument_name": "沪铜",
                    "exchange_id": "SHFE",
                    "product_id": "cu",
                    "ins_class": "FUTURE",
                    "volume_multiple": 5,
                    "expire_datetime": datetime(
                        2027, min(index + 1, 12), 15, tzinfo=UTC
                    ).timestamp(),
                }
            )
            for index in reversed(range(size))
        ),
        updated_at=datetime.now(UTC),
        catalog_version="v1",
    )


class TermWorker(MarketWorker):
    def __init__(self, failure=None):
        super().__init__()
        self.active = 0
        self.peak = 0
        self.calls = []
        self.failure = failure
        self.value = catalog()

    def catalog(self):
        return self.value

    def query_research(self, query):
        future = Future()
        self.calls.append(query)
        self.active += 1
        self.peak = max(self.peak, self.active)

        def complete():
            self.active -= 1
            if future.cancelled():
                return
            if self.failure:
                future.set_exception(self.failure)
                return
            rows = (
                ()
                if query.symbol.endswith("02")
                else (SettlementRow(day=query.start, price=81000),)
            )
            future.set_result(
                SettlementResult(
                    symbol=query.symbol,
                    received_at=datetime.now(UTC),
                    rows=rows,
                    coverage_start=query.start if rows else None,
                    coverage_end=query.end if rows else None,
                    availability="available" if rows else "no-coverage",
                )
            )

        asyncio.get_running_loop().call_later(0.001, complete)
        return future


def test_term_uses_exact_settlement_day_sorts_expiry_and_preserves_missing_months():
    worker = TermWorker()
    result = asyncio.run(
        query_term(
            worker,
            TermQuery(product="SHFE.cu", basis="settlement", day=date(2026, 11, 30)),
        )
    )
    assert result.universe == "current-catalog"
    assert len(result.rows) == 6
    assert result.rows[0].symbol == "SHFE.cu2701"
    assert result.rows[1].symbol == "SHFE.cu2702"
    assert result.rows[1].price is None and result.rows[1].day is None
    assert result.rows[0].price == 81000
    assert result.rows[0].day == date(2026, 11, 30)
    assert worker.peak == 4 and worker.active == 0
    assert all(query.start == query.end == date(2026, 11, 30) for query in worker.calls)


def test_term_rejects_missing_units_unknown_product_and_unbounded_universe():
    value = catalog()
    for changed, product in (
        (value, "SHFE.unknown"),
        (
            value.model_copy(
                update={
                    "items": tuple(
                        item.model_copy(update={"quote_unit": None})
                        for item in value.items
                    )
                }
            ),
            "SHFE.cu",
        ),
        (catalog(25), "SHFE.cu"),
    ):
        with pytest.raises(BusinessError):
            term_instruments(changed, product)


def test_term_propagates_failure_without_empty_success_or_unstarted_work():
    worker = TermWorker(BusinessError("UPSTREAM_FAILED", "上游查询失败。"))
    with pytest.raises(BusinessError, match="上游"):
        asyncio.run(
            query_term(
                worker,
                TermQuery(
                    product="SHFE.cu", basis="settlement", day=date(2026, 11, 30)
                ),
            )
        )
    assert len(worker.calls) == 4
    assert worker.active == 0


def test_term_does_not_publish_a_result_across_catalog_versions(monkeypatch):
    worker = TermWorker()
    original = worker.catalog
    calls = 0

    def changed():
        nonlocal calls
        calls += 1
        return original().model_copy(update={"catalog_version": str(calls)})

    monkeypatch.setattr(worker, "catalog", changed)
    with pytest.raises(BusinessError, match="已更新"):
        asyncio.run(
            query_term(
                worker,
                TermQuery(
                    product="SHFE.cu", basis="settlement", day=date(2026, 11, 30)
                ),
            )
        )


def test_term_api_requires_local_session_and_rejects_unsupported_basis(tmp_path):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        client.headers["Origin"] = settings.origin
        query = {"product": "SHFE.cu", "basis": "settlement", "day": "2026-11-30"}
        assert (
            client.post("/api/v1/research/term-structure", json=query).status_code
            == 401
        )
        client.post("/api/v1/session", json={"token": access.issue_bootstrap()})
        assert (
            client.post("/api/v1/research/term-structure", json=query).status_code
            == 503
        )
        app.state.runtime.data_connection.worker = TermWorker()
        response = client.post("/api/v1/research/term-structure", json=query)
        assert response.status_code == 200, response.text
        assert response.json()["day"] == query["day"]
        for patch in ({"basis": "last"}, {"day": "2026-02-30"}, {"product": "cu"}):
            assert (
                client.post(
                    "/api/v1/research/term-structure", json={**query, **patch}
                ).status_code
                == 422
            )
