from concurrent.futures import Future

from fastapi.testclient import TestClient

from tide_business.adapters.tqsdk.research import research_from_records
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


class ResearchWorker(MarketWorker):
    def query_research(self, query):
        future = Future()
        future.set_result(
            research_from_records(
                query,
                [
                    {
                        "symbol": query.symbol,
                        "datetime": "20261130",
                        "settlement": 81000.5,
                    },
                ],
            )
        )
        return future


def test_daily_query_contract_validation_and_not_ready(tmp_path):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        client.headers["Origin"] = settings.origin
        query = {
            "kind": "settlement",
            "symbol": "SHFE.cu2701",
            "start": "2026-11-01",
            "end": "2026-11-30",
        }
        assert client.post("/api/v1/research/query", json=query).status_code == 401
        client.post("/api/v1/session", json={"token": access.issue_bootstrap()})
        assert (
            client.post("/api/v1/research/query", json=query).json()["error"]["code"]
            == "DATA_NOT_READY"
        )
        app.state.runtime.data_connection.worker = ResearchWorker()
        response = client.post("/api/v1/research/query", json=query)
        assert response.status_code == 200, response.text
        assert response.json()["rows"] == [{"day": "2026-11-30", "price": 81000.5}]
        assert response.json()["unit"] is None
        for patch in (
            {"end": "2026-10-01"},
            {"start": "2020-01-01"},
            {"kind": "python"},
            {"end": "2026-02-30"},
            {"formula": "x"},
        ):
            assert (
                client.post(
                    "/api/v1/research/query", json={**query, **patch}
                ).status_code
                == 422
            )
