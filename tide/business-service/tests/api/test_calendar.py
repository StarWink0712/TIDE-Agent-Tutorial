import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from tide_business.adapters.calendar import CalendarService, holiday_dates
from tide_business.app import create_app
from tide_business.errors import BusinessError
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings

HOLIDAYS = ["2026-01-01", "2026-10-01", "2026-12-31"]


def test_holidays_weekends_and_coverage_are_not_guessed(tmp_path):
    service = CalendarService(tmp_path, lambda: HOLIDAYS)
    result = service.month("2026-10")
    days = {row.day.day: row.trading for row in result.days}
    assert len(days) == 31
    assert not days[1]
    assert not days[3] and not days[4]
    assert days[2]
    assert result.coverage_start.isoformat() == "2026-01-01"
    with pytest.raises(BusinessError) as outside:
        service.month("2027-01")
    assert outside.value.code == "CALENDAR_OUT_OF_RANGE"
    with pytest.raises(BusinessError):
        service.month("2026-13")


def test_parallel_reads_share_download_and_restart_uses_cache(tmp_path):
    calls = []
    ready = Barrier(2)

    def fetch():
        calls.append(1)
        return HOLIDAYS

    service = CalendarService(tmp_path, fetch)

    def read():
        ready.wait()
        return service.month("2026-12")

    with ThreadPoolExecutor(max_workers=2) as pool:
        work = [pool.submit(read) for _ in range(2)]
        assert all(not future.result().stale for future in work)
    assert len(calls) == 1
    restored = CalendarService(
        tmp_path, lambda: pytest.fail("Fresh cache should avoid network")
    )
    assert len(restored.month("2026-11").days) == 30


def test_expired_cache_is_explicitly_stale_on_download_failure(tmp_path):
    CalendarService(tmp_path, lambda: HOLIDAYS).month("2026-10")
    cache = tmp_path / "trading-calendar.json"
    value = json.loads(cache.read_text())
    value["fetched_at"] = (datetime.now(UTC) - timedelta(days=3)).isoformat()
    cache.write_text(json.dumps(value))
    calls = []

    def failed():
        calls.append(1)
        raise BusinessError("CALENDAR_UNAVAILABLE", "网络不可用。")

    service = CalendarService(tmp_path, failed)
    assert service.month("2026-10").stale
    assert service.month("2026-11").stale
    assert len(calls) == 1
    with pytest.raises(BusinessError):
        CalendarService(tmp_path / "empty", failed).month("2026-10")


def test_invalid_holiday_documents_do_not_become_an_empty_calendar():
    for value in ([], {}, [123], ["2026-02-30"], ["20261001"]):
        with pytest.raises(BusinessError):
            holiday_dates(value)


def test_calendar_api_without_market_credentials(tmp_path):
    settings, access = Settings(), LocalAccess()
    app = create_app(settings, AppPaths.resolve(tmp_path), access)
    with TestClient(app, base_url=settings.origin) as client:
        app.state.runtime.calendar = CalendarService(
            tmp_path / "calendar", lambda: HOLIDAYS
        )
        assert (
            client.get(
                "/api/v1/instruments/calendar", params={"month": "2026-10"}
            ).status_code
            == 401
        )
        client.post(
            "/api/v1/session",
            json={"token": access.issue_bootstrap()},
            headers={"Origin": settings.origin},
        )
        result = client.get("/api/v1/instruments/calendar", params={"month": "2026-10"})
        assert result.status_code == 200
        assert result.json()["days"][0] == {"day": "2026-10-01", "trading": False}
        assert result.json()["stale"] is False
        assert (
            client.get(
                "/api/v1/instruments/calendar", params={"month": "2026-13"}
            ).status_code
            == 422
        )
        assert (
            client.get(
                "/api/v1/instruments/calendar", params={"month": "2027-01"}
            ).json()["error"]["code"]
            == "CALENDAR_OUT_OF_RANGE"
        )
