from datetime import date

import pytest

from tide_business.adapters.tqsdk.research import research_from_records
from tide_business.adapters.tqsdk.research_queue import ResearchQueue
from tide_business.errors import BusinessError
from tide_business.modules.research.schemas import RankingQuery, SettlementQuery


def settlement_query():
    return SettlementQuery(
        kind="settlement",
        symbol="SHFE.cu2701",
        start=date(2026, 11, 27),
        end=date(2026, 11, 30),
    )


def test_settlement_filters_extra_trading_days_and_preserves_missing_prices():
    result = research_from_records(
        settlement_query(),
        [
            {"symbol": "SHFE.cu2701", "datetime": "20261127", "settlement": 81000.0},
            {
                "symbol": "SHFE.cu2701",
                "datetime": "20261130",
                "settlement": float("nan"),
            },
            {"symbol": "SHFE.cu2701", "datetime": "20261201", "settlement": 82000.0},
        ],
    )
    assert len(result.rows) == 2
    assert result.rows[1].price is None
    assert result.unit is None
    assert result.coverage_end == date(2026, 11, 30)
    with pytest.raises(BusinessError, match="合约不匹配"):
        research_from_records(settlement_query(), [{"symbol": "DCE.i2701"}])


def test_ranking_uses_requested_metric_and_does_not_substitute_next_trading_day():
    query = RankingQuery(
        kind="ranking", symbol="SHFE.cu2701", day=date(2026, 11, 30), metric="long"
    )
    result = research_from_records(
        query,
        [
            {
                "symbol": query.symbol,
                "datetime": "20261130",
                "broker": "会员 A",
                "long_oi": 300,
                "long_ranking": 2,
                "long_change": float("nan"),
                "volume": 5000,
            },
            {
                "symbol": query.symbol,
                "datetime": "20261201",
                "broker": "会员 A",
                "long_oi": 600,
                "long_ranking": 1,
            },
        ],
    )
    assert result.rows[0].quantity == 300
    assert result.rows[0].change is None
    empty = research_from_records(
        query, [{"symbol": query.symbol, "datetime": "20261201"}]
    )
    assert empty.rows == ()
    assert empty.availability == "no-coverage"
    assert empty.coverage_start is None


def test_research_queue_bounds_active_work_cancellation_and_disconnect():
    queue = ResearchQueue()
    futures = [queue.submit(settlement_query()) for _ in range(8)]
    assert futures[0].cancel()
    active = queue.take_new()
    assert len(active) == 7
    assert not futures[1].cancel()
    last = queue.submit(settlement_query())
    with pytest.raises(BusinessError, match="繁忙"):
        queue.submit(settlement_query())
    result = research_from_records(settlement_query(), [])
    queue.finish(futures[1], result)
    assert futures[1].result() == result
    queue.close()
    with pytest.raises(BusinessError, match="已断开"):
        last.result()
    assert futures[0].cancelled()
