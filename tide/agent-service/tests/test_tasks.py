import asyncio
import json

import pytest
from langchain_core.messages import AIMessage
from pydantic import SecretStr

from tests.test_engine import binding
from tide_agent.content_schemas import ContentInput
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.schemas import Decision, ProviderInput, StartTask


async def configured(runtime, *, background=False):
    service = runtime.tasks
    # Lifecycle tests control approval explicitly; queue tests exercise the scheduler.
    if not background:
        service.queue.wake = lambda _: None
    await service.providers.save(
        "deepseek",
        ProviderInput(
            name="DeepSeek",
            expected_revision=0,
            api_key=SecretStr("offline-key"),
            remember_key=False,
            config={
                "protocol": "openai",
                "endpoint": "https://example.com",
                "model_id": "test",
                "max_input_tokens": 32_000,
            },
        ),
    )
    return service


def request(id="task-1", question="第一个问题"):
    return StartTask(
        id=id,
        conversation_id="conversation-1",
        provider_id="deepseek",
        model_revision=1,
        question=question,
    )


async def test_stream_replay_idempotency_and_continued_conversation(tmp_path):
    # 第 06 章配套读法：先发一轮，再重复同一请求，再补读事件，最后继续新问题。
    # 分别观察模型调用次数、事件内容、下一轮输入消息，而不是只看 HTTP 是否成功。
    # 再次 runtime.open 模拟重启，验证历史来自 SQLite，不只在 Python 字典里。
    model = binding(AIMessage(content="第一段回答"), AIMessage(content="第二段回答"))
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        task = await service.start(request())
        await service.running[task.request.id]
        assert task.status == "completed"
        assert "第一段回答" in "".join(str(e.data.get("text", "")) for e in task.events)
        assert await service.start(request()) is task
        assert len(model.chat.seen_messages) == 1
        replay = [part async for part in service.events(task.request.id, 1)]
        assert json.loads(replay[-1].split("data: ")[1])["type"] == "completed"
        follow_up = await service.start(request("task-2", "接着讨论"))
        await service.running[follow_up.request.id]
        assert any(
            message.content == "第一个问题" for message in model.chat.seen_messages[-1]
        )
        with pytest.raises(AgentError, match="标识"):
            await service.start(request(question="不同请求"))
    async with runtime.open():
        assert len(runtime.tasks.tasks) == 2
        assert runtime.tasks.tasks["task-1"].status == "completed"


async def test_approval_survives_restart_and_reentered_session_key(
    tmp_path, monkeypatch
):
    from tide_agent.task_queue import TaskQueue

    monkeypatch.setattr(TaskQueue, "wake", lambda *_: None)
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "write_file",
                    "id": "call-1",
                    "args": {
                        "file_path": "/memories/AGENTS.md",
                        "content": "用户喜欢日线",
                    },
                }
            ],
        ),
        AIMessage(content="已记住。"),
    )
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        task = await service.start(request())
        await service.running[task.request.id]
        assert task.status == "awaiting_approval"
        assert task.events[-1].type == "approval"
        assert not (runtime.paths.memories / "AGENTS.md").exists()
    async with runtime.open():
        service = runtime.tasks
        saved = await service.providers.get("deepseek")
        await service.providers.save(
            "deepseek",
            ProviderInput(
                name=saved.name,
                config=saved.config,
                expected_revision=1,
                api_key=SecretStr("offline-key"),
                remember_key=False,
            ),
        )
        decision = Decision(call_id="call-1", decision="approve")
        await service.decide("task-1", decision)
        await service.running["task-1"]
        await service.decide("task-1", decision)
        assert service.get("task-1").status == "completed"
        assert (runtime.paths.memories / "AGENTS.md").read_text() == "用户喜欢日线"


async def test_stop_pending_approval_does_not_replay_it_in_next_turn(tmp_path):
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "write_file",
                    "id": "blocked",
                    "args": {"file_path": "/memories/AGENTS.md", "content": "不要写入"},
                }
            ],
        ),
        AIMessage(content="新的回答"),
    )
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        task = await service.start(request())
        await service.running[task.request.id]
        await service.stop(task.request.id)
        count = len(task.events)
        follow_up = await service.start(request("task-2", "换一个问题"))
        await service.running[follow_up.request.id]
        assert follow_up.thread_id != task.thread_id
        assert not (runtime.paths.memories / "AGENTS.md").exists()
        assert len(task.events) == count
        assert follow_up.status == "completed"


async def test_cancel_running_task_is_durable_and_session_key_is_not_saved(tmp_path):
    model = binding(AIMessage(content="慢回答"))
    model.chat.sleep = 0.1
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        task = await service.start(request())
        while task.status == "queued":
            await asyncio.sleep(0)
        await service.stop(task.request.id)
        assert task.events[-1].type == "stopped"
        assert task.status == "stopped"
        persisted = await service.store.tasks()
        assert persisted[0].status == "stopped"
        assert "offline-key" not in persisted[0].model_dump_json()
    async with runtime.open():
        with pytest.raises(AgentError, match="API Key"):
            runtime.tasks.providers.read_key(
                await runtime.tasks.providers.get("deepseek")
            )


async def test_local_history_and_permanent_conversation_deletion_survive_restart(
    tmp_path,
):
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "write_file",
                    "id": "unused-memory",
                    "args": {"file_path": "/memories/AGENTS.md", "content": "不应写入"},
                }
            ],
        ),
        AIMessage(content="第二轮回答"),
        AIMessage(content="第三轮回答"),
        AIMessage(content="保留的其他对话"),
    )
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        for id in ("task-1", "task-2", "task-3"):
            task = await service.start(request(id, id))
            await service.running[id]
            if id == "task-1":
                assert task.status == "awaiting_approval"
                await service.stop(id)
        threads = {task.thread_id for task in service.tasks.values()}
        assert len(threads) == 2
        other = request("other-task", "另一个对话")
        other.conversation_id = "other-conversation"
        await service.start(other)
        await service.running[other.id]
        note = ContentInput(
            title="研究笔记",
            body={"kind": "document", "format": "markdown", "text": "对话内容"},
            expected_revision=0,
        )
        await service.store.save_content("conversation-1", "note", note, "publish-1")
        await service.store.save_content("other-conversation", "other-note", note)

    async with runtime.open():
        service = runtime.tasks
        saved = await service.store.tasks()
        assert [task.request.id for task in saved] == [
            "task-1",
            "task-2",
            "task-3",
            "other-task",
        ]
        assert saved[1].status == saved[2].status == "completed"
        assert "第二轮回答" in "".join(
            str(e.data.get("text", "")) for e in saved[1].events
        )
        assert "第三轮回答" in "".join(
            str(e.data.get("text", "")) for e in saved[2].events
        )
        for thread in threads:
            assert await runtime.checkpointer.aget_tuple(
                {"configurable": {"thread_id": thread}}
            )
        await service.delete_conversation("conversation-1")
        assert list(service.tasks) == ["other-task"]
        assert list(service.conversations) == ["other-conversation"]
        assert [item.id for item in await service.store.contents()] == ["other-note"]
        for thread in threads:
            assert (
                await runtime.checkpointer.aget_tuple(
                    {"configurable": {"thread_id": thread}}
                )
                is None
            )
        async with service.store.connection.execute(
            "SELECT DISTINCT task_id FROM tide_events"
        ) as cursor:
            assert await cursor.fetchall() == [("other-task",)]
        async with service.store.connection.execute(
            "SELECT id FROM tide_content_operations WHERE conversation_id=?",
            ("conversation-1",),
        ) as cursor:
            assert await cursor.fetchall() == []

    async with runtime.open():
        assert list(runtime.tasks.tasks) == ["other-task"]
        assert list(runtime.tasks.conversations) == ["other-conversation"]
        assert [item.id for item in await runtime.tasks.store.contents()] == [
            "other-note"
        ]
        for thread in threads:
            assert (
                await runtime.checkpointer.aget_tuple(
                    {"configurable": {"thread_id": thread}}
                )
                is None
            )
