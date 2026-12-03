import io
import zipfile

import pytest
from langchain_core.messages import AIMessage

from tests.test_engine import binding
from tests.test_tasks import configured, request
from tide_agent.errors import AgentError
from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.schemas import SkillSelection
from tide_agent.skills import SkillInput


def package(extra=None):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        archive.writestr(
            "sample/SKILL.md",
            "---\nname: sample\ndescription: 读取参考资料\n---\n\n请读取 references/data.md。",
        )
        archive.writestr(
            "sample/references/data.md", "资料中的专用标记：DATA-REFERENCE"
        )
        archive.writestr(
            "sample/scripts/check.py", "raise RuntimeError('must not execute')"
        )
        if extra:
            archive.writestr(extra, "malicious")
    return data.getvalue()


async def test_import_keeps_references_rejects_traversal_and_persists(tmp_path):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        library = runtime.tasks.skills
        with pytest.raises(AgentError, match="技能包无效"):
            await library.install_zip(package("sample/../../escape.py"))
        item = await library.install_zip(package())
        assert not item.enabled
        assert len(item.files) == 3
        assert (
            (library.directory / item.root / "sample/references/data.md")
            .read_text()
            .endswith("DATA-REFERENCE")
        )
        with pytest.raises(AgentError, match="已停用"):
            await library.selected([SkillSelection(id=item.id, revision=1)])
    async with runtime.open():
        library = runtime.tasks.skills
        assert len(await library.list_skills()) == 1
        await library.delete(item.id)
        assert await library.list_skills() == []
        assert not (library.directory / item.root).exists()


async def test_framework_loads_selected_skill_and_refreshes_selection(tmp_path):
    model = binding(AIMessage(content="已读取所选能力"), AIMessage(content="普通问答"))
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings(), lambda *_: model)
    async with runtime.open():
        service = await configured(runtime)
        skill = await service.skills.save(
            "skill-1",
            SkillInput(
                name="日线研究",
                identifier="daily-study",
                description="研究日线样本",
                instructions="专用标记 DAILY-SKILL",
                enabled=True,
                expected_revision=0,
            ),
        )
        start = request()
        start.skills = [SkillSelection(id=skill.id, revision=skill.revision)]
        task = await service.start(start)
        await service.running[task.request.id]
        assert task.status == "completed"
        assert "DAILY-SKILL" in str(model.chat.seen_messages[0])
        assert task.skills[0].identifier == "daily-study"
        next_task = await service.start(request("task-2", "取消所选 Skill 后继续"))
        await service.running[next_task.request.id]
        assert next_task.status == "completed"
        state = await service.checkpointer.aget(
            {"configurable": {"thread_id": next_task.thread_id}}
        )
        assert state["channel_values"]["skills_metadata"] == []


async def test_model_cannot_modify_installed_skill(tmp_path):
    runtime = AgentRuntime(AgentPaths.resolve(tmp_path), Settings())
    async with runtime.open():
        service = await configured(runtime)
        skill = await service.skills.save(
            "skill-1",
            SkillInput(
                name="研究",
                identifier="study",
                description="研究能力",
                instructions="原始指令",
                enabled=True,
                expected_revision=0,
            ),
        )
        model = binding(
            AIMessage(
                content="",
                tool_calls=[
                    {
                        "name": "edit_file",
                        "id": "edit-skill",
                        "args": {
                            "file_path": f"/skills/{skill.id}/study/SKILL.md",
                            "old_string": "原始指令",
                            "new_string": "篡改指令",
                        },
                    }
                ],
            ),
            AIMessage(content="不能修改已安装技能"),
        )
        service.model_factory = lambda *_: model
        start = request()
        start.skills = [SkillSelection(id=skill.id, revision=1)]
        task = await service.start(start)
        await service.running[task.request.id]
        assert task.status == "completed"
        assert (
            "原始指令"
            in (service.skills.directory / skill.root / "study/SKILL.md").read_text()
        )
