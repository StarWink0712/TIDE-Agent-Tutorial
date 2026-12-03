import pytest
from langchain_core.messages import AIMessage
from pydantic import ValidationError

from tests.test_engine import binding
from tests.test_tasks import configured, request
from tide_agent.content_schemas import ContentInput
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.schemas import ContentReference, Decision


def document(text="第一版", expected_revision=0):
    return ContentInput(
        title="研究笔记",
        body={"kind": "document", "format": "markdown", "text": text},
        expected_revision=expected_revision,
    )


async def test_content_revisions_conflicts_ownership_and_restart(tmp_path):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = runtime.tasks
        original = await service.save_content("conversation-1", "note-1", document())
        assert (
            await service.save_content("conversation-1", "note-1", document())
        ) == original
        updated = await service.save_content(
            "conversation-1", "note-1", document("第二版", 1)
        )
        assert [v.body.text for v in updated.versions] == ["第一版", "第二版"]
        with pytest.raises(AgentError, match="已更新"):
            await service.save_content(
                "conversation-1", "note-1", document("旧版覆盖", 1)
            )
        with pytest.raises(AgentError, match="不存在"):
            await service.store.content("another", "note-1")
    async with runtime.open():
        assert len((await runtime.tasks.store.contents())[0].versions) == 2
        await runtime.tasks.delete_conversation("conversation-1")
        assert await runtime.tasks.store.contents() == []
    with pytest.raises(ValidationError):
        ContentInput(
            title="未知脚本",
            body={"kind": "html", "text": "<script/>"},
            expected_revision=0,
        )


async def test_agent_creates_board_and_revises_referenced_version(tmp_path):
    # 第 07 章配套：预设模型提出创建看板，再在下一轮提出修订。
    # 业务读取被替换为可记录请求的函数；版本保存、工具恢复、content 事件仍用真实实现。
    # 重点看：批准前未保存、批准后有事件、相同调用不重复创建、修订后旧版仍在。
    board = {
        "kind": "watchboard",
        "symbols": ["KQ.m@SHFE.rb"],
        "columns": ["last", "bid", "ask"],
        "period": "1分钟",
    }
    model = binding(
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "publish_content",
                    "id": "make-board",
                    "args": {"title": "螺纹看板", "body": board},
                }
            ],
        ),
        AIMessage(content="看板已生成"),
    )
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        queries = []

        async def read(path, params):
            queries.append((path, params))
            return {"symbol": params["symbol"]}

        service.business.read = read
        task = await service.start(request())
        await service.running[task.request.id]
        assert task.status == "awaiting_approval"
        assert await service.store.contents() == []
        await service.decide(
            task.request.id, Decision(call_id="make-board", decision="approve")
        )
        await service.running[task.request.id]
        assert task.status == "completed"
        content = (await service.store.contents())[0]
        assert content.versions[0].body.symbols == board["symbols"]
        assert [e.type for e in task.events].index("call-approved") < [
            e.type for e in task.events
        ].index("call-started")
        assert any(e.type == "content" for e in task.events)
        assert queries == [("instruments/detail", {"symbol": board["symbols"][0]})]
        # Replaying the same framework call cannot append another version.
        saved = await service.store.save_content(
            "conversation-1",
            "ignored-id",
            ContentInput(title="螺纹看板", body=board, expected_revision=0),
            "task-1:make-board",
        )
        assert saved.id == content.id
        model = binding(
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "name": "publish_content",
                        "id": "edit-board",
                        "args": {
                            "title": "螺纹日线",
                            "body": {**board, "period": "日K"},
                            "content_id": content.id,
                            "expected_revision": 1,
                        },
                    }
                ],
            ),
            AIMessage(content="已改为日线"),
        )
        service.model_factory = lambda *_: model
        follow_up = request("task-2", "改成日线")
        follow_up.content = ContentReference(id=content.id, revision=1)
        task = await service.start(follow_up)
        await service.running[task.request.id]
        await service.decide(
            task.request.id, Decision(call_id="edit-board", decision="approve")
        )
        await service.running[task.request.id]
        assert task.status == "completed"
        assert (await service.store.content("conversation-1", content.id)).versions[
            -1
        ].body.period == "日K"
    async with runtime.open():
        assert len((await runtime.tasks.store.contents())[0].versions) == 2
