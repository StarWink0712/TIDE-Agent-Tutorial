"""One bounded SDK query; credentials arrive on stdin, never on the command line."""

import os
import sys
from contextlib import redirect_stdout

from pydantic import BaseModel, ConfigDict, SecretStr

from tide_business.adapters.tqsdk.bars import bars_from_records
from tide_business.adapters.tqsdk.client import TqClient
from tide_business.errors import BusinessError
from tide_business.modules.history.range_schemas import (
    MAX_RANGE_BARS,
    HistoryRangeQuery,
    HistoryRangeResult,
    RangeFailure,
    RangeReply,
)
from tide_business.modules.history.schemas import PERIOD_SECONDS
from tide_business.modules.history.service import select_bars


class RangeCommand(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str
    password: SecretStr
    query: HistoryRangeQuery


def range_result(
    query: HistoryRangeQuery, records: list[dict[str, object]]
) -> HistoryRangeResult:
    if len(records) > MAX_RANGE_BARS + 1:
        raise BusinessError(
            "RANGE_TOO_LARGE", "返回数据超出区间上限，请缩小范围。", 422
        )
    window = bars_from_records(records, PERIOD_SECONDS[query.period])
    items = tuple(bar for bar in window.items if query.start <= bar.time < query.end)
    if len(items) > MAX_RANGE_BARS:
        raise BusinessError(
            "RANGE_TOO_LARGE", "返回数据超出区间上限，请缩小范围。", 422
        )
    if any(a.time >= b.time for a, b in zip(items, items[1:], strict=False)):
        raise BusinessError("INVALID_UPSTREAM_DATA", "历史数据时间顺序无效。")
    selected = select_bars(
        query.symbol,
        query.period,
        window.model_copy(
            update={
                "items": items,
                "source_time": items[-1].time if items else None,
                "earlier_available": False,
            }
        ),
        MAX_RANGE_BARS,
    )
    return HistoryRangeResult(
        **selected.model_dump(), requested_start=query.start, requested_end=query.end
    )


def execute(command: RangeCommand) -> HistoryRangeResult:
    client = TqClient(command.username, command.password.get_secret_value())
    try:
        return range_result(command.query, client.read_range(command.query))
    finally:
        client.close()


def main() -> None:
    with open(os.devnull, "w") as quiet, redirect_stdout(quiet):
        try:
            command = RangeCommand.model_validate_json(sys.stdin.buffer.read(65536))
            reply = RangeReply(result=execute(command))
        except BusinessError as error:
            reply = RangeReply(
                error=RangeFailure(
                    code=error.code, message=error.message, status=error.status
                )
            )
        except Exception:
            reply = RangeReply(
                error=RangeFailure(
                    code="HISTORY_UNAVAILABLE",
                    message="历史区间未能取得，请检查账户权限和网络。",
                    status=503,
                )
            )
    sys.stdout.write(reply.model_dump_json())


if __name__ == "__main__":
    main()
