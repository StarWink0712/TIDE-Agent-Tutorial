import asyncio
import time
from typing import Annotated, cast

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from tide_business.api.dependencies import RuntimeDependency
from tide_business.errors import BusinessError
from tide_business.modules.alerts.schemas import EventPage, ReadRequest
from tide_business.modules.alerts.service import mark_read, read_events
from tide_business.runtime.lifecycle import BusinessRuntime

router = APIRouter(prefix="/api/v1/alerts", tags=["alerts"])


@router.get("/events", operation_id="get_alert_events", response_model_by_alias=False)
def events(
    runtime: RuntimeDependency,
    before: Annotated[int | None, Query(ge=1)] = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 200,
) -> EventPage:
    if runtime.storage is None:
        raise BusinessError("NOT_READY", "提醒服务尚未就绪。")
    return read_events(runtime.storage, before, limit)


@router.post("/read", status_code=204, operation_id="mark_alerts_read")
def read(request: ReadRequest, runtime: RuntimeDependency) -> None:
    if runtime.storage is None:
        raise BusinessError("NOT_READY", "提醒服务尚未就绪。")
    mark_read(runtime.storage, request.event_ids)
    if runtime.alerts is not None:
        runtime.alerts.changed()


@router.websocket("/stream")
async def stream(socket: WebSocket) -> None:
    runtime = cast(BusinessRuntime, socket.app.state.runtime)
    if (
        socket.headers.get("host")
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
    if runtime.alerts is None:
        await socket.close(code=1013)
        return
    await socket.accept()
    previous = None
    sequence = 0
    last_send = 0.0
    receive = asyncio.create_task(socket.receive())
    try:
        while True:
            ready, _ = await asyncio.wait({receive}, timeout=0.25)
            if ready:
                if receive.result()["type"] == "websocket.disconnect":
                    return
                await socket.close(code=1003)
                return
            snapshot = runtime.alerts.snapshot
            changed = snapshot != previous
            if changed or time.monotonic() - last_send >= 10:
                sequence += 1
                await asyncio.wait_for(
                    socket.send_json(
                        {
                            "type": "snapshot" if changed else "heartbeat",
                            "sequence": sequence,
                            **(snapshot.model_dump(mode="json") if changed else {}),
                        }
                    ),
                    timeout=5,
                )
                previous = snapshot
                last_send = time.monotonic()
    except (WebSocketDisconnect, TimeoutError, ConnectionError):
        pass
    finally:
        receive.cancel()
        await asyncio.gather(receive, return_exceptions=True)
