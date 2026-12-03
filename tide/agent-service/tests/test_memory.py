import pytest
from langchain_core.messages import AIMessage

from tests.test_engine import binding
from tests.test_tasks import configured, request
from tide_agent.api.memory import Memory, read_memory, save_memory
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings


async def test_memory_edits_conflicts_and_next_turn_reload(tmp_path):
    model = binding(AIMessage(content="第一轮"), AIMessage(content="第二轮"))
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        original = await read_memory(service)
        saved = await save_memory(
            Memory(text="用户偏好 ONE", revision=original.revision), service
        )
        first = await service.start(request())
        await service.running[first.request.id]
        assert "用户偏好 ONE" in str(model.chat.seen_messages[0][0].content)
        with pytest.raises(AgentError, match="已变化"):
            await save_memory(Memory(text="旧内容", revision="0"), service)
        await save_memory(Memory(text="用户偏好 TWO", revision=saved.revision), service)
        second = await service.start(request("task-2", "继续"))
        await service.running[second.request.id]
        assert "用户偏好 TWO" in str(model.chat.seen_messages[-1][0].content)
        assert "用户偏好 ONE" not in str(model.chat.seen_messages[-1][0].content)
