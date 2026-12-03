from typing import Literal

from tide_business.errors import BusinessError
from tide_business.modules.instruments.schemas import TradingSession


def sessions_from_record(record: dict[str, object]) -> tuple[TradingSession, ...]:
    sessions = []
    kinds: tuple[Literal["day", "night"], ...] = ("day", "night")
    for kind in kinds:
        value = record.get(f"trading_time_{kind}")
        if value is None:
            continue
        if not isinstance(value, list):
            raise BusinessError("INVALID_UPSTREAM_DATA", "合约交易时段格式无效。")
        for pair in value:
            if (
                not isinstance(pair, (list, tuple))
                or len(pair) != 2
                or not all(isinstance(item, str) for item in pair)
            ):
                raise BusinessError("INVALID_UPSTREAM_DATA", "合约交易时段格式无效。")
            sessions.append(
                TradingSession.model_validate(
                    {"kind": kind, "start": pair[0], "end": pair[1]}
                )
            )
    return tuple(sessions)
