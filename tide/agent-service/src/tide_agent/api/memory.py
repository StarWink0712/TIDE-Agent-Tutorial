"""User control of the framework's explicit long-term memory file."""

# 学习入口：第 04 章。用户在设置页编辑的就是框架下轮会读取的同一份 AGENTS.md。
# revision 取文件修改时间，避免旧页面覆盖新文本；活动任务存在时暂不接受手动修改。
# 写临时文件再替换，避免普通读取看到写到一半的正文。长期记忆不是某条聊天的附件。

from fastapi import APIRouter
from pydantic import Field

from tide_agent.api.conversations import Tasks
from tide_agent.errors import AgentError
from tide_agent.schemas import TERMINAL, Contract

router = APIRouter(prefix="/api/v1/memory", tags=["memory"])


class Memory(Contract):
    text: str = Field(max_length=200_000)
    revision: str


@router.get("", operation_id="read_agent_memory")
async def read_memory(tasks: Tasks) -> Memory:
    path = tasks.paths.memories / "AGENTS.md"
    if not path.exists():
        return Memory(text="", revision="0")
    return Memory(
        text=path.read_text(encoding="utf-8"), revision=str(path.stat().st_mtime_ns)
    )


@router.put("", operation_id="save_agent_memory")
async def save_memory(body: Memory, tasks: Tasks) -> Memory:
    async with tasks.control:
        if any(task.status not in TERMINAL for task in tasks.tasks.values()):
            raise AgentError("CONFLICT", "请先停止活动任务，再修改记忆。", 409)
        current = await read_memory(tasks)
        if current.revision != body.revision:
            raise AgentError("CONFLICT", "记忆已变化，请重新读取。", 409)
        path = tasks.paths.memories / "AGENTS.md"
        temporary = path.with_suffix(".tmp")
        temporary.write_text(body.text, encoding="utf-8")
        temporary.replace(path)
        return await read_memory(tasks)
