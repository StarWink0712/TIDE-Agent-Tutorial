import asyncio
import json
import sys
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi import Request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from tests.adapters.test_bars import row
from tests.adapters.test_term import catalog
from tide_business.adapters.credentials import Credentials
from tide_business.adapters.tqsdk.client import TqClient
from tide_business.adapters.tqsdk.range_process import range_result
from tide_business.adapters.tqsdk.worker import MarketWorker
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.modules.data_connection.service import DataConnectionService
from tide_business.modules.history.range_schemas import (
    HistoryRangeQuery,
    HistoryRangeResult,
)
from tide_business.modules.history.range_service import HistoryRangeService
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings


def query():
    return HistoryRangeQuery(
        symbol="SHFE.cu2701",
        period="1m",
        start=datetime(2026, 11, 30, tzinfo=UTC),
        end=datetime(2026, 11, 30, 0, 3, tzinfo=UTC),
    )


def test_range_limits_timezone_and_exclusive_end_preserve_missing_values():
    request = query()
    records = [
        {
            "id": index,
            "datetime": int((request.start + timedelta(minutes=index)).timestamp())
            * 1_000_000_000,
            "open": 100,
            "high": 101,
            "low": 99,
            "close": 100 + index,
            "volume": None,
            "close_oi": None,
        }
        for index in range(4)
    ]
    result = range_result(request, records)
    assert len(result.items) == 3
    assert result.items[-1].time < request.end
    assert result.items[0].volume is None and result.partial
    assert result.coverage_complete is None and not result.has_more
    assert range_result(request, []).items == []
    for patch in (
        {"start": "2026-11-30T00:00:00"},
        {"end": request.start.isoformat()},
        {"end": "2027-11-30T00:00:00Z"},
        {"period": "1mo"},
        {"output_path": "/tmp/unrequested"},
    ):
        with pytest.raises(ValidationError):
            HistoryRangeQuery.model_validate(
                {**request.model_dump(mode="json"), **patch}
            )
    with pytest.raises(BusinessError, match="顺序"):
        range_result(request, [records[1], records[0]])


def test_public_sdk_permission_error_is_classified_without_echoing_sdk_text():
    client = TqClient.__new__(TqClient)

    def denied(*args):
        raise Exception(
            "get_kline_data_series 数据获取方式仅限专业版用户使用 secret-value"
        )

    client._api = SimpleNamespace(get_kline_data_series=denied)
    with pytest.raises(BusinessError) as caught:
        client.read_range(query())
    assert caught.value.status == 403
    assert caught.value.code == "HISTORY_PERMISSION_REQUIRED"
    assert "secret-value" not in caught.value.message


@pytest.mark.parametrize(
    ("period", "start", "end", "days", "labels", "counts"),
    [
        (
            "1w",
            "2025-12-29",
            "2026-01-12",
            ["2025-12-31", "2026-01-02", "2026-01-05"],
            ["2025-12-29", "2026-01-05"],
            [2, 1],
        ),
        (
            "1mo",
            "2024-02-01",
            "2024-04-01",
            ["2024-02-28", "2024-02-29", "2024-03-01"],
            ["2024-02-01", "2024-03-01"],
            [2, 1],
        ),
        (
            "1y",
            "2025-01-01",
            "2027-01-01",
            ["2025-12-31", "2026-01-05", "2026-01-06"],
            ["2025-01-01", "2026-01-01"],
            [1, 2],
        ),
    ],
)
def test_calendar_ranges_request_daily_data_and_keep_calendar_boundaries(
    period, start, end, days, labels, counts
):
    request = HistoryRangeQuery(
        symbol="SHFE.cu2701",
        period=period,
        start=f"{start}T00:00:00+08:00",
        end=f"{end}T00:00:00+08:00",
    )
    records = [row(day, index) for index, day in enumerate([*days, end])]
    calls = []

    def read(*args):
        calls.append(args)
        return SimpleNamespace(to_dict=lambda _: records)

    client = TqClient.__new__(TqClient)
    client._api = SimpleNamespace(get_kline_data_series=read)
    result = range_result(request, client.read_range(request))
    assert calls[0] == (request.symbol, 86400, request.start, request.end)
    assert [str(item.time.date()) for item in result.items] == labels
    assert [item.source_count for item in result.items] == counts
    assert result.items[-1].closed is None and result.coverage_complete is None
    assert result.requested_end == request.end


def test_calendar_ranges_reject_partial_periods_and_accept_equivalent_utc_boundaries():
    base = {
        "symbol": "SHFE.cu2701",
        "period": "1mo",
        "start": "2024-01-31T16:00:00Z",
        "end": "2024-02-29T16:00:00Z",
    }
    assert HistoryRangeQuery.model_validate(base).period == "1mo"
    for patch in (
        {"start": "2024-02-02T00:00:00+08:00"},
        {"end": "2024-03-01T00:00:00.001+08:00"},
        {"period": "1y"},
        {"period": "1w"},
    ):
        with pytest.raises(ValidationError, match="起止边界"):
            HistoryRangeQuery.model_validate({**base, **patch})
    request = HistoryRangeQuery.model_validate(base)
    records = [row("2024-02-28"), row("2024-02-29", 2)]
    records[0]["volume"] = None
    result = range_result(request, records)
    assert result.partial and result.items[0].volume is None
    assert range_result(request, []).items == []


class RangeWorker(MarketWorker):
    def __init__(self):
        super().__init__()
        self.value = catalog()

    def catalog(self):
        return self.value


def service(tmp_path, timeout=2):
    credentials = Credentials(tmp_path / "config")
    credentials.save("range-test", "test-password-not-real", False)
    return HistoryRangeService(
        DataConnectionService(credentials, RangeWorker()), tmp_path / "cache", timeout
    )


def substitute_process(monkeypatch, program):
    original = asyncio.create_subprocess_exec
    launched = []

    async def create(*args, **kwargs):
        process = await original(sys.executable, "-c", program, **kwargs)
        launched.append((args, kwargs, process))
        return process

    monkeypatch.setattr(asyncio, "create_subprocess_exec", create)
    return launched


def test_isolated_process_protocol_no_argv_credentials_and_temporary_cache_removed(
    tmp_path, monkeypatch
):
    expected = HistoryRangeResult(
        symbol=query().symbol,
        period="1m",
        items=[],
        status="ready",
        requested_start=query().start,
        requested_end=query().end,
    )
    program = (
        "import json,sys,os; c=json.load(sys.stdin); assert c['password']=='test-password-not-real'; os.makedirs(os.path.expanduser('~')+'/.tqsdk/data_series_1'); print("
        + repr(json.dumps({"result": expected.model_dump(mode="json")}))
        + ")"
    )
    launched = substitute_process(monkeypatch, program)
    reader = service(tmp_path)
    result = asyncio.run(reader.query(query()))
    assert result == expected
    args, kwargs, process = launched[0]
    assert args[-1] == "tide_business.adapters.tqsdk.range_process"
    assert "test-password" not in " ".join(args)
    assert kwargs["env"]["HOME"] == kwargs["env"]["USERPROFILE"]
    assert process.returncode == 0
    assert list((tmp_path / "cache").iterdir()) == []
    assert not reader._busy


def test_timeout_and_malformed_reply_are_failures_and_always_reap_process(
    tmp_path, monkeypatch
):
    launched = substitute_process(monkeypatch, "import time; time.sleep(10)")
    reader = service(tmp_path, timeout=0.01)
    with pytest.raises(BusinessError) as caught:
        asyncio.run(reader.query(query()))
    assert caught.value.code == "UPSTREAM_TIMEOUT"
    assert launched[0][2].returncode is not None
    assert not reader._busy and not list((tmp_path / "cache").iterdir())
    # Replace only the protocol producer; no SDK or real credentials are used.
    monkeypatch.undo()
    substitute_process(monkeypatch, "print('invalid-result')")
    reader = service(tmp_path)
    with pytest.raises(BusinessError) as malformed:
        asyncio.run(reader.query(query()))
    assert malformed.value.code == "HISTORY_WORKER_FAILED"
    assert not reader._busy


def test_busy_cancel_disconnect_and_shutdown_release_only_history_process(
    tmp_path, monkeypatch
):
    launched = substitute_process(monkeypatch, "import time; time.sleep(10)")

    async def run():
        reader = service(tmp_path)
        task = asyncio.create_task(reader.query(query()))
        while reader._process is None:
            await asyncio.sleep(0.005)
        with pytest.raises(BusinessError) as busy:
            await reader.query(query())
        assert busy.value.code == "HISTORY_BUSY"
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert not reader._busy
        again = asyncio.create_task(reader.query(query()))
        while reader._process is None:
            await asyncio.sleep(0.005)
        reader.connection.worker.value = catalog().model_copy(
            update={"catalog_version": "new"}
        )
        with pytest.raises(BusinessError) as disconnected:
            await again
        assert disconnected.value.code == "DISCONNECTED"
        final = asyncio.create_task(reader.query(query()))
        while reader._process is None:
            await asyncio.sleep(0.005)
        await reader.close()
        assert not reader._busy
        assert not list((tmp_path / "cache").iterdir())
        with pytest.raises(BusinessError):
            await final
        assert not reader._busy

    asyncio.run(run())
    assert all(process.returncode is not None for _, _, process in launched)
    assert not list((tmp_path / "cache").iterdir())


def test_launch_failure_is_sanitized_and_cleans_up(tmp_path, monkeypatch):
    async def failed(*args, **kwargs):
        raise OSError("private-path-or-details")

    monkeypatch.setattr(asyncio, "create_subprocess_exec", failed)
    reader = service(tmp_path)
    with pytest.raises(BusinessError) as caught:
        asyncio.run(reader.query(query()))
    assert caught.value.code == "HISTORY_WORKER_FAILED"
    assert "private-path" not in caught.value.message
    assert not reader._busy and not list((tmp_path / "cache").iterdir())


def test_http_query_auth_validation_and_client_disconnect_cancel(tmp_path, monkeypatch):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        client.headers["Origin"] = settings.origin
        body = query().model_dump(mode="json")
        assert client.post("/api/v1/history/range", json=body).status_code == 401
        client.post("/api/v1/session", json={"token": access.issue_bootstrap()})
        assert client.post("/api/v1/history/range", json=body).status_code == 503
        assert (
            client.post(
                "/api/v1/history/range", json={**body, "period": "1mo"}
            ).status_code
            == 422
        )
        cancelled = []

        async def read(_):
            try:
                await asyncio.sleep(10)
            finally:
                cancelled.append(True)

        async def disconnected(_):
            return True

        monkeypatch.setattr(app.state.runtime.history_ranges, "query", read)
        monkeypatch.setattr(Request, "is_disconnected", disconnected)
        assert client.post("/api/v1/history/range", json=body).status_code == 499
        assert cancelled == [True]
