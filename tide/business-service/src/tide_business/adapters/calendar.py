"""Read TqSdk's public holiday source without blocking its market thread."""

import json
import logging
from collections.abc import Callable
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from threading import Lock
from urllib.error import URLError
from urllib.request import urlopen

from tide_business.errors import BusinessError
from tide_business.modules.instruments.calendar_schemas import (
    CalendarDay,
    CalendarMonth,
)

SOURCE_URL = "https://files.shinnytech.com/shinny_chinese_holiday.json"
MAX_BYTES = 256 * 1024
logger = logging.getLogger(__name__)


def fetch_holidays() -> object:
    try:
        with urlopen(SOURCE_URL, timeout=15) as response:
            body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise BusinessError("CALENDAR_INVALID", "交易日历来源数据过大。")
        return json.loads(body)
    except (URLError, TimeoutError, OSError, ValueError) as error:
        logger.warning("calendar_download_failed error_type=%s", type(error).__name__)
        raise BusinessError(
            "CALENDAR_UNAVAILABLE", "交易日历暂不可用，请稍后重试。"
        ) from None


def holiday_dates(value: object) -> frozenset[date]:
    if not isinstance(value, list) or not value or len(value) > 10000:
        raise BusinessError("CALENDAR_INVALID", "交易日历来源格式无效。")
    holidays = set()
    for item in value:
        if not isinstance(item, str):
            raise BusinessError("CALENDAR_INVALID", "交易日历来源日期无效。")
        try:
            parsed = date.fromisoformat(item)
        except ValueError:
            raise BusinessError("CALENDAR_INVALID", "交易日历来源日期无效。") from None
        if parsed.isoformat() != item:
            raise BusinessError("CALENDAR_INVALID", "交易日历来源日期无效。")
        holidays.add(parsed)
    return frozenset(holidays)


@dataclass(frozen=True)
class HolidaySnapshot:
    holidays: frozenset[date]
    fetched_at: datetime


class CalendarService:
    def __init__(
        self, cache_dir: Path, fetch: Callable[[], object] = fetch_holidays
    ) -> None:
        self._path = cache_dir / "trading-calendar.json"
        self._fetch = fetch
        self._lock = Lock()
        self._snapshot: HolidaySnapshot | None = None
        self._retry_after = datetime.min.replace(tzinfo=UTC)

    def _read_cache(self) -> HolidaySnapshot | None:
        try:
            with self._path.open("rb") as stream:
                content = stream.read(MAX_BYTES + 1)
            if len(content) > MAX_BYTES:
                return None
            value = json.loads(content)
            if (
                not isinstance(value, dict)
                or value.get("version") != 1
                or value.get("source") != SOURCE_URL
                or not isinstance(value.get("fetched_at"), str)
            ):
                return None
            stamp = datetime.fromisoformat(value["fetched_at"])
            if stamp.tzinfo is None:
                return None
            return HolidaySnapshot(holiday_dates(value.get("holidays")), stamp)
        except FileNotFoundError:
            return None
        except (OSError, ValueError, BusinessError) as error:
            logger.warning("calendar_cache_invalid error_type=%s", type(error).__name__)
            return None

    def _save_cache(self, snapshot: HolidaySnapshot) -> None:
        temporary = self._path.with_suffix(".tmp")
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            temporary.write_text(
                json.dumps(
                    {
                        "version": 1,
                        "source": SOURCE_URL,
                        "fetched_at": snapshot.fetched_at.isoformat(),
                        "holidays": [
                            day.isoformat() for day in sorted(snapshot.holidays)
                        ],
                    }
                ),
                encoding="utf-8",
            )
            temporary.replace(self._path)
        except OSError as error:
            logger.warning(
                "calendar_cache_write_failed error_type=%s", type(error).__name__
            )
        finally:
            with suppress(OSError):
                temporary.unlink(missing_ok=True)

    def month(self, month: str) -> CalendarMonth:
        try:
            start = date.fromisoformat(f"{month}-01")
            following = (
                start.replace(year=start.year + 1, month=1)
                if start.month == 12
                else start.replace(month=start.month + 1)
            )
        except ValueError:
            raise BusinessError("INVALID_DATE", "日历月份无效。", 422) from None
        end = following - timedelta(days=1)
        with self._lock:
            now = datetime.now(UTC)
            if self._snapshot is None:
                self._snapshot = self._read_cache()
            stale = (
                self._snapshot is None
                or now - self._snapshot.fetched_at >= timedelta(days=1)
            )
            if stale and now >= self._retry_after:
                try:
                    holidays = holiday_dates(self._fetch())
                    self._snapshot = HolidaySnapshot(holidays, datetime.now(UTC))
                    self._save_cache(self._snapshot)
                    stale = False
                except BusinessError:
                    self._retry_after = now + timedelta(minutes=1)
                    if self._snapshot is None:
                        raise
            snapshot = self._snapshot
            if snapshot is None:
                raise BusinessError(
                    "CALENDAR_UNAVAILABLE", "交易日历暂不可用，请稍后重试。"
                )
            first = date(min(snapshot.holidays).year, 1, 1)
            last = date(max(snapshot.holidays).year, 12, 31)
            if start < first or end > last:
                raise BusinessError(
                    "CALENDAR_OUT_OF_RANGE", f"日历覆盖范围为 {first} 至 {last}。", 422
                )
            days = tuple(
                CalendarDay(
                    day=(day := start + timedelta(days=index)),
                    trading=day.weekday() < 5 and day not in snapshot.holidays,
                )
                for index in range((end - start).days + 1)
            )
            return CalendarMonth(
                month=month,
                coverage_start=first,
                coverage_end=last,
                fetched_at=snapshot.fetched_at,
                stale=stale,
                days=days,
            )
