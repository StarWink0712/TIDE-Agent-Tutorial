"""Normalize daily SDK frames; never send mutable DataFrames across threads."""

from datetime import UTC, date, datetime

from tide_business.adapters.tqsdk.client import finite_number
from tide_business.errors import BusinessError
from tide_business.modules.research.schemas import (
    RankingQuery,
    RankingResult,
    RankingRow,
    ResearchQuery,
    ResearchResult,
    SettlementResult,
    SettlementRow,
)


def source_day(value: object) -> date:
    if not isinstance(value, str):
        raise BusinessError("INVALID_UPSTREAM_DATA", "数据服务返回的交易日无效。")
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise BusinessError(
            "INVALID_UPSTREAM_DATA", "数据服务返回的交易日无效。"
        ) from None


def research_from_records(
    query: ResearchQuery, records: list[dict[str, object]]
) -> ResearchResult:
    received = datetime.now(UTC)
    if isinstance(query, RankingQuery):
        rows: list[RankingRow] = []
        quantity_field = "volume" if query.metric == "volume" else f"{query.metric}_oi"
        for record in records:
            if record.get("symbol") != query.symbol:
                raise BusinessError("INVALID_UPSTREAM_DATA", "会员排名合约不匹配。")
            if source_day(record.get("datetime")) != query.day:
                continue
            rank = finite_number(record.get(f"{query.metric}_ranking"))
            quantity = finite_number(record.get(quantity_field))
            member = record.get("broker")
            if (
                rank is None
                or not rank.is_integer()
                or rank < 1
                or quantity is None
                or quantity < 0
                or not isinstance(member, str)
                or not member
            ):
                raise BusinessError("INVALID_UPSTREAM_DATA", "会员排名字段无效。")
            rows.append(
                RankingRow(
                    rank=int(rank),
                    member=member,
                    quantity=quantity,
                    change=finite_number(record.get(f"{query.metric}_change")),
                )
            )
        return RankingResult(
            symbol=query.symbol,
            day=query.day,
            metric=query.metric,
            unit="手",
            received_at=received,
            coverage_start=query.day if rows else None,
            coverage_end=query.day if rows else None,
            availability="available" if rows else "no-coverage",
            rows=tuple(sorted(rows, key=lambda row: (row.rank, row.member))),
        )
    settlements: dict[date, SettlementRow] = {}
    for record in records:
        if record.get("symbol") != query.symbol:
            raise BusinessError("INVALID_UPSTREAM_DATA", "结算价合约不匹配。")
        day = source_day(record.get("datetime"))
        if not query.start <= day <= query.end:
            continue
        if day in settlements:
            raise BusinessError("INVALID_UPSTREAM_DATA", "结算价交易日重复。")
        settlements[day] = SettlementRow(
            day=day, price=finite_number(record.get("settlement"))
        )
    ordered = tuple(settlements[day] for day in sorted(settlements))
    return SettlementResult(
        symbol=query.symbol,
        received_at=received,
        coverage_start=ordered[0].day if ordered else None,
        coverage_end=ordered[-1].day if ordered else None,
        availability="available" if ordered else "no-coverage",
        rows=ordered,
    )
