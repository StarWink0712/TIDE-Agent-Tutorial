"""General tool preferences and conversation file exchange."""

import base64

from fastapi import APIRouter, Query

from tide_agent.api.conversations import Tasks
from tide_agent.errors import AgentError
from tide_agent.schemas import TERMINAL, Identifier
from tide_agent.tools.contracts import (
    FileUpload,
    ToolPreferences,
    ToolSettings,
    WorkspaceFile,
)

router = APIRouter(prefix="/api/v1", tags=["tools"])


@router.get("/tools", operation_id="get_agent_tools")
async def get_tools(tasks: Tasks) -> ToolSettings:
    return await tasks.general.settings()


@router.put("/tools", operation_id="save_agent_tools")
async def save_tools(body: ToolPreferences, tasks: Tasks) -> ToolSettings:
    async with tasks.control:
        return await tasks.general.save(body)


@router.get("/conversations/{id}/files", operation_id="list_conversation_files")
async def list_files(id: Identifier, tasks: Tasks) -> list[WorkspaceFile]:
    return tasks.general.files(id).list()


@router.post("/conversations/{id}/files", operation_id="upload_conversation_file")
async def upload_file(id: Identifier, body: FileUpload, tasks: Tasks) -> WorkspaceFile:
    async with tasks.control:
        if any(
            task.request.conversation_id == id and task.status not in TERMINAL
            for task in tasks.tasks.values()
        ):
            raise AgentError("CONFLICT", "请等当前任务结束后再上传文件。", 409)
        await tasks.general.require("files")
        await tasks.ensure_conversation(id, body.name)
        return tasks.general.files(id).upload(body)


@router.get("/conversations/{id}/files/content", operation_id="read_conversation_file")
async def read_file(
    id: Identifier, tasks: Tasks, name: str = Query(max_length=160)
) -> FileUpload:
    return FileUpload(
        name=name, data=base64.b64encode(tasks.general.files(id).read(name)).decode()
    )
