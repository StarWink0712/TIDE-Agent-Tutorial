import json
import math
from datetime import timedelta

from tide_business.adapters.tqsdk.quotes import quote_from_record


def test_quote_missing_values_stay_null_and_source_time_has_timezone():
    quote = quote_from_record(
        "SHFE.cu2701",
        {
            "datetime": "2026-12-01 21:01:02.123456",
            "last_price": 81000,
            "pre_settlement": 80000,
            "highest": math.nan,
            "open_interest": 13000,
            "pre_open_interest": 12500,
            "ask_price1": 81010,
            "ask_volume1": 2,
            "ask_price2": math.nan,
            "ask_volume2": 0,
        },
    )
    assert quote.updated_at.utcoffset() == timedelta(hours=8)
    assert quote.change == 1.25
    assert quote.position_change == 500
    assert len(quote.asks) == 1
    assert quote.bids == ()
    assert json.loads(quote.model_dump_json())["high"] is None


def test_initial_quote_without_timestamp_does_not_publish_values():
    quote = quote_from_record("SHFE.cu2701", {"datetime": "", "last_price": 0})
    assert quote.last_price is None
    assert quote.updated_at is None


def test_zero_settlement_does_not_produce_infinite_change():
    quote = quote_from_record(
        "SHFE.cu2701",
        {"datetime": "2026-12-01 21:00:00", "last_price": 10, "pre_settlement": 0},
    )
    assert quote.change is None
    assert quote.change_amount == 10
