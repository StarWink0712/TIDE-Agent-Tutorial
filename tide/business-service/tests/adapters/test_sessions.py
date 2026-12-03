import pytest
from pydantic import ValidationError

from tide_business.adapters.tqsdk.client import instrument_from_record
from tide_business.adapters.tqsdk.sessions import sessions_from_record
from tide_business.errors import BusinessError


def test_catalog_copies_day_and_extended_night_times_without_calendar_assumptions():
    raw = {
        "instrument_id": "SHFE.cu2701",
        "instrument_name": "沪铜",
        "exchange_id": "SHFE",
        "product_id": "cu",
        "ins_class": "FUTURE",
        "trading_time_day": [["09:00:00", "10:15:00"], ["10:30:00", "11:30:00"]],
        "trading_time_night": [["21:00:00", "25:00:00"]],
    }
    instrument = instrument_from_record(raw)
    assert [session.kind for session in instrument.trading_sessions] == [
        "day",
        "day",
        "night",
    ]
    assert instrument.trading_sessions[-1].end == "25:00:00"
    raw["trading_time_night"][0][1] = "26:30:00"
    assert instrument.trading_sessions[-1].end == "25:00:00"
    assert sessions_from_record({"trading_time_day": None}) == ()


def test_invalid_sessions_are_not_published_as_valid_trading_hours():
    with pytest.raises(BusinessError):
        sessions_from_record({"trading_time_day": "09:00-15:00"})
    for pair in (["21:00:00", "01:00:00"], ["09:99:00", "15:00:00"]):
        with pytest.raises(ValidationError):
            sessions_from_record({"trading_time_night": [pair]})
