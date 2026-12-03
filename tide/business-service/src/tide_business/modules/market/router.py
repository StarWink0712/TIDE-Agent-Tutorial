import asyncio
import json
import time
import uuid
from typing import Annotated, cast

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import RootModel, ValidationError

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError
from tide_business.modules.history.schemas import BarResult, BarSubscribeRequest
from tide_business.modules.market.schemas import QuotePacket, SubscribeRequest
from tide_business.modules.market.tick_reader import read_tick_window
from tide_business.modules.market.tick_schemas import TickResult, TickSubscribeRequest
from tide_business.runtime.lifecycle import BusinessRuntime

router = APIRouter(prefix="/api/v1/market", tags=["market"])


class StreamRequest(
    RootModel[SubscribeRequest | BarSubscribeRequest | TickSubscribeRequest]
):
    pass


@router.get("/ticks", operation_id="get_tick_window")
async def ticks(
    runtime: RuntimeDependency,
    symbol: Annotated[str, Query(min_length=1, max_length=160)],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> TickResult:
    return await read_tick_window(runtime.data_connection.worker, symbol, limit)


@router.get("/quotes", operation_id="get_quote_snapshot")
async def quote_snapshot(
    runtime: RuntimeDependency,
    symbols: Annotated[str, Query(min_length=1, max_length=32768)],
) -> QuotePacket:
    wanted = list(dict.fromkeys(symbols.split(",")))
    owner = uuid.uuid4().hex
    worker = runtime.data_connection.worker
    worker.subscribe(owner, wanted)
    try:
        deadline = time.monotonic() + 2
        while True:
            packet = worker.read_quotes(wanted)
            if not packet.pending or time.monotonic() >= deadline:
                return packet
            await asyncio.sleep(0.05)
    finally:
        worker.unsubscribe(owner)


@router.websocket("/stream")
async def quote_stream(socket: WebSocket) -> None:
    runtime = cast(BusinessRuntime, socket.app.state.runtime)
    host = socket.headers.get("host")
    if (
        host
        not in {
            f"127.0.0.1:{runtime.settings.port}",
            f"localhost:{runtime.settings.port}",
        }
        or socket.headers.get("origin") not in runtime.settings.allowed_origins
        or not runtime.access.authenticated(
            socket.cookies.get(runtime.access.cookie_name)
        )
    ):
        await socket.close(code=1008)
        return
    await socket.accept()
    worker = runtime.data_connection.worker
    owner = uuid.uuid4().hex
    symbols: list[str] = []
    request_id = 0
    sequence = 0
    previous: QuotePacket | BarResult | TickResult | None = None
    bar_request: BarSubscribeRequest | None = None
    tick_request: TickSubscribeRequest | None = None
    last_send = time.monotonic()

    async def send(kind: str, payload: dict[str, object]) -> None:
        nonlocal sequence, last_send
        sequence += 1
        await asyncio.wait_for(
            socket.send_json(
                {
                    "type": kind,
                    "sequence": sequence,
                    "request_id": request_id,
                    **payload,
                }
            ),
            timeout=5,
        )
        last_send = time.monotonic()

    receive = asyncio.create_task(socket.receive_text())
    try:
        while True:
            ready, _ = await asyncio.wait({receive}, timeout=0.25)
            if ready:
                text = receive.result()
                if len(text) > 65536:
                    await socket.close(code=1009)
                    return
                receive = asyncio.create_task(socket.receive_text())
                try:
                    message = StreamRequest.model_validate_json(text).root
                    if message.request_id <= request_id:
                        raise BusinessError(
                            "INVALID_REQUEST", "订阅请求编号必须递增。", 422
                        )
                    if isinstance(message, BarSubscribeRequest):
                        worker.subscribe_bars(owner, message.symbol, message.period)
                        worker.unsubscribe(owner)
                        worker.unsubscribe_ticks(owner)
                        bar_request = message
                        tick_request = None
                        symbols = []
                        acknowledgement: dict[str, object] = {
                            "symbol": message.symbol,
                            "period": message.period,
                        }
                    elif isinstance(message, TickSubscribeRequest):
                        worker.subscribe_ticks(owner, message.symbol)
                        worker.unsubscribe(owner)
                        worker.unsubscribe_bars(owner)
                        tick_request = message
                        bar_request = None
                        symbols = []
                        acknowledgement = {"symbol": message.symbol}
                    else:
                        worker.subscribe(owner, message.symbols)
                        worker.unsubscribe_bars(owner)
                        worker.unsubscribe_ticks(owner)
                        symbols = list(dict.fromkeys(message.symbols))
                        bar_request = None
                        tick_request = None
                        acknowledgement = {"symbols": symbols}
                    request_id = message.request_id
                    previous = None
                    await send("ack", acknowledgement)
                except (ValidationError, json.JSONDecodeError):
                    await send(
                        "error",
                        {"code": "INVALID_REQUEST", "message": "订阅请求格式无效。"},
                    )
                    continue
                except BusinessError as exc:
                    await send("error", {"code": exc.code, "message": exc.message})
                    continue
            if tick_request is not None:
                tick_window = worker.read_ticks(tick_request.symbol, tick_request.limit)
                if tick_window != previous:
                    await send("ticks_snapshot", tick_window.model_dump(mode="json"))
                previous = tick_window
            elif bar_request is not None:
                series = worker.read_bars(
                    bar_request.symbol, bar_request.period, bar_request.limit
                )
                if series != previous:
                    await send("bars_snapshot", series.model_dump(mode="json"))
                previous = series
            elif request_id:
                packet = worker.read_quotes(symbols)
                if previous is None:
                    await send("snapshot", packet.model_dump(mode="json"))
                elif packet != previous:
                    old = {
                        item.symbol: item for item in cast(QuotePacket, previous).items
                    }
                    changed = packet.model_copy(
                        update={
                            "items": [
                                item
                                for item in packet.items
                                if old.get(item.symbol) != item
                            ]
                        }
                    )
                    await send("delta", changed.model_dump(mode="json"))
                previous = packet
            if time.monotonic() - last_send >= 10:
                await send("heartbeat", {})
    except BusinessError as exc:
        try:
            await send("error", {"code": exc.code, "message": exc.message})
            await socket.close(code=1013)
        except (WebSocketDisconnect, TimeoutError, ConnectionError):
            pass
    except (WebSocketDisconnect, TimeoutError, ConnectionError):
        pass
    finally:
        receive.cancel()
        await asyncio.gather(receive, return_exceptions=True)
        worker.unsubscribe(owner)
        worker.unsubscribe_bars(owner)
        worker.unsubscribe_ticks(owner)
