"""Model configuration, conversation control and replayable SSE."""

# 学习入口：第 02、06 章。业务网关把 /api/v1/agent/... 转发到这些内部接口。
# 路由只做入参校验、调用应用服务、选择 HTTP 返回形式，不在接口函数里写模型循环。
# 追一次提问：start_task -> TaskService.start；随后 events -> TaskService.events。
# 请求完成和任务完成是两回事：创建接口先返回，模型回答通过另一条 SSE 连接逐步送出。

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel
from starlette.responses import StreamingResponse

from tide_agent.content_schemas import ContentInput, ContentItem
from tide_agent.errors import AgentError
from tide_agent.schemas import (
    TERMINAL,
    Conversation,
    ConversationPatch,
    Decision,
    EnqueueTask,
    Identifier,
    ProviderInput,
    ProviderSettings,
    QueueControl,
    StartTask,
    TaskRecord,
)
from tide_agent.skills import SkillInput, SkillView
from tide_agent.tasks import TaskService

router = APIRouter(prefix="/api/v1", tags=["agent"])


def service(request: Request) -> TaskService:
    tasks: TaskService | None = request.app.state.runtime.tasks
    if tasks is None:
        raise AgentError("UNAVAILABLE", "Agent 尚未就绪。")
    return tasks


Tasks = Annotated[TaskService, Depends(service)]


@router.get("/models", operation_id="list_agent_models")
async def models(tasks: Tasks) -> ProviderSettings:
    return await tasks.providers.list()


@router.put("/models/{id}", operation_id="save_agent_model")
async def save_model(
    id: Identifier, body: ProviderInput, tasks: Tasks
) -> ProviderSettings:
    saved = await tasks.providers.save(id, body)
    for conversation in tasks.conversations:
        tasks.queue.wake(conversation)
    return saved


@router.post("/models/{id}/default", operation_id="set_default_agent_model")
async def default_model(id: Identifier, tasks: Tasks) -> ProviderSettings:
    return await tasks.providers.set_default(id)


@router.post("/models/{id}/check", status_code=204, operation_id="check_agent_model")
async def check_model(id: Identifier, tasks: Tasks) -> Response:
    await tasks.providers.check(id)
    return Response(status_code=204)


class History(BaseModel):
    conversations: list[Conversation]
    tasks: list[TaskRecord]
    contents: list[ContentItem]


class QueueState(BaseModel):
    conversations: list[Conversation]
    task_ids: list[str]


@router.get("/queue", operation_id="read_agent_queue")
async def queue_state(tasks: Tasks) -> QueueState:
    return QueueState(
        conversations=list(tasks.conversations.values()), task_ids=list(tasks.tasks)
    )


@router.post("/queue", status_code=204, operation_id="enqueue_agent_task")
async def enqueue(body: EnqueueTask, tasks: Tasks) -> Response:
    await tasks.queue.enqueue(body.request, body.interrupt)
    return Response(status_code=204)


@router.post(
    "/conversations/{id}/queue", status_code=204, operation_id="control_agent_queue"
)
async def control_queue(id: Identifier, body: QueueControl, tasks: Tasks) -> Response:
    await tasks.queue.control(id, body)
    return Response(status_code=204)


@router.get("/history", operation_id="get_agent_history")
async def history(tasks: Tasks) -> History:
    return History(
        conversations=list(tasks.conversations.values()),
        tasks=list(tasks.tasks.values()),
        contents=await tasks.store.contents(),
    )


@router.get("/skills", operation_id="list_agent_skills")
async def skills(tasks: Tasks) -> list[SkillView]:
    return list(await tasks.skills.list_skills())


def require_idle_skill(tasks: TaskService, id: str) -> None:
    if any(
        task.status not in TERMINAL
        and any(skill.id == id for skill in task.request.skills)
        for task in tasks.tasks.values()
    ):
        raise AgentError("CONFLICT", "请先停止正在使用此 Skill 的任务。", 409)


@router.put("/skills/{id}", operation_id="save_agent_skill")
async def save_skill(id: Identifier, body: SkillInput, tasks: Tasks) -> SkillView:
    async with tasks.control:
        require_idle_skill(tasks, id)
        return await tasks.skills.save(id, body)


@router.delete("/skills/{id}", status_code=204, operation_id="delete_agent_skill")
async def delete_skill(id: Identifier, tasks: Tasks) -> Response:
    async with tasks.control:
        require_idle_skill(tasks, id)
        await tasks.skills.delete(id)
    return Response(status_code=204)


@router.post("/skills/official", operation_id="install_official_tqsdk_skill")
async def official_skill(tasks: Tasks) -> SkillView:
    return await tasks.skills.install_official()


@router.post("/skills/import", operation_id="import_agent_skill_zip")
async def import_skill(request: Request, tasks: Tasks) -> SkillView:
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > 2_000_000:
            raise AgentError("VALIDATION_ERROR", "技能包超过 2 MB。", 413)
    return await tasks.skills.install_zip(bytes(data))


@router.put(
    "/conversations/{conversation_id}/contents/{id}", operation_id="save_agent_content"
)
async def save_content(
    conversation_id: Identifier, id: Identifier, body: ContentInput, tasks: Tasks
) -> ContentItem:
    return await tasks.save_content(conversation_id, id, body)


@router.get(
    "/conversations/{conversation_id}/contents/{id}", operation_id="read_agent_content"
)
async def read_content(
    conversation_id: Identifier, id: Identifier, tasks: Tasks
) -> ContentItem:
    return await tasks.store.content(conversation_id, id)


@router.patch(
    "/conversations/{id}", status_code=204, operation_id="update_agent_conversation"
)
async def update_conversation(
    id: Identifier, body: ConversationPatch, tasks: Tasks
) -> Response:
    await tasks.update_conversation(id, body)
    return Response(status_code=204)


@router.delete(
    "/conversations/{id}", status_code=204, operation_id="delete_agent_conversation"
)
async def delete_conversation(id: Identifier, tasks: Tasks) -> Response:
    await tasks.delete_conversation(id)
    return Response(status_code=204)


@router.post("/tasks", status_code=201, operation_id="start_agent_task")
async def start_task(body: StartTask, tasks: Tasks) -> TaskRecord:
    return await tasks.start(body)


@router.get("/tasks/{id}", operation_id="get_agent_task")
async def task(id: Identifier, tasks: Tasks) -> TaskRecord:
    return tasks.get(id)


@router.post("/tasks/{id}/stop", status_code=204, operation_id="stop_agent_task")
async def stop(id: Identifier, tasks: Tasks) -> Response:
    await tasks.stop(id)
    return Response(status_code=204)


@router.post("/tasks/{id}/decisions", status_code=204, operation_id="decide_agent_tool")
async def decide(id: Identifier, body: Decision, tasks: Tasks) -> Response:
    await tasks.decide(id, body)
    return Response(status_code=204)


@router.get("/tasks/{id}/events", operation_id="stream_agent_task_events")
async def events(
    id: Identifier, tasks: Tasks, after: Annotated[int, Query(ge=0)] = 0
) -> StreamingResponse:
    task = tasks.get(id)
    if after > len(task.events):
        raise AgentError("VALIDATION_ERROR", "事件序号超出当前任务。", 422)
    return StreamingResponse(
        tasks.events(id, after),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
