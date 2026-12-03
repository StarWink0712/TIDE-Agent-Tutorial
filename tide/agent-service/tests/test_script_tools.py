import asyncio
import json
import os

import pytest
from langchain_core.tools import ToolException

from tide_agent.runtime.lifecycle import AgentRuntime
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings
from tide_agent.script_tools import recover_script_runs, script_tools
from tide_agent.tools.contracts import ToolPreferences
from tide_agent.tools.research_runner import collect_outputs, execute_research
from tide_agent.tools.workspace import ConversationFiles


@pytest.mark.parametrize(
    "name",
    [".hidden.csv", "page.html", "nested/.secret.csv"],
)
def test_outputs_reject_unsupported_files(tmp_path, name):
    file = tmp_path / name
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text("result")
    with pytest.raises(ToolException):
        collect_outputs(tmp_path)


def test_outputs_reject_links_and_limits(tmp_path):
    output = tmp_path / "outputs"
    output.mkdir()
    source = tmp_path / "source.csv"
    source.write_text("private")
    os.link(source, output / "linked.csv")
    with pytest.raises(ToolException, match="链接"):
        collect_outputs(output)
    (output / "linked.csv").unlink()
    for index in range(21):
        (output / f"{index}.csv").write_text("x")
    with pytest.raises(ToolException, match="最多20个"):
        collect_outputs(output)


def test_outputs_reject_large_files(tmp_path):
    with (tmp_path / "large.csv").open("wb") as stream:
        stream.truncate(5_000_001)
    with pytest.raises(ToolException, match="每个5MB"):
        collect_outputs(tmp_path)


def test_restart_recovers_script_status_without_executing_it(tmp_path):
    files = ConversationFiles(tmp_path, "c1")
    files.write("runs/job/status.json", b'{"status":"running","task_id":"task1"}')
    files.write("runs/done/status.json", b'{"status":"completed"}')
    recover_script_runs(files)
    assert json.loads(files.read("runs/job/status.json"))["status"] == "interrupted"
    assert json.loads(files.read("runs/done/status.json"))["status"] == "completed"


async def test_data_export_and_script_results_are_saved(tmp_path, monkeypatch):
    async with AgentRuntime(AgentPaths.resolve(tmp_path), Settings()).open() as runtime:
        service = runtime.tasks
        settings = await service.general.save(ToolPreferences(python_enabled=True))
        assert (
            next(group for group in settings.groups if group.id == "python").status
            == "ready"
        )
        calls = []

        async def read(path, params):
            calls.append((path, params))
            return {
                "symbol": "SHFE.cu2701",
                "period": "1d",
                "source": "TqSdk",
                "partial": True,
                "items": [
                    {"time": "2026-12-02T00:00:00+08:00", "close": 100, "volume": None}
                ],
            }

        monkeypatch.setattr(service.business, "read", read)
        tools = {
            tool.name: tool
            for tool in script_tools(service.business, service.general, "c1", "task1")
        }
        exported = await tools["download_research_data"].ainvoke(
            {"symbol": "SHFE.cu2701"}
        )
        files = service.general.files("c1")
        assert exported["rows"] == 1 and exported["partial"] is True
        assert "100,," in files.read(exported["csv"]).decode()
        assert json.loads(files.read(exported["metadata"]))["source"] == "TqSdk"
        files.write("research.py", b"print(42)")

        async def execute(code, root, timeout):
            assert root == files.root and code == "print(42)"
            return {
                "exit_code": 0,
                "stdout": "42\n",
                "stderr": "",
                "truncated": False,
            }, {"equity.csv": b"equity\n100"}

        monkeypatch.setattr("tide_agent.script_tools.execute_research", execute)
        result = await tools["run_research_script"].ainvoke({"script": "research.py"})
        assert result["status"] == "completed"
        assert files.read(result["artifacts"][0]["name"]) == b"equity\n100"
        assert json.loads(files.read(result["record"]))["task_id"] == "task1"
        assert files.read(result["source"]) == b"print(42)"
        assert service.general.files("c2").list() == []


@pytest.mark.parametrize("cancel", [False, True])
async def test_script_failure_and_cancellation_are_persisted(
    tmp_path, monkeypatch, cancel
):
    async with AgentRuntime(AgentPaths.resolve(tmp_path), Settings()).open() as runtime:
        service = runtime.tasks
        await service.general.save(ToolPreferences(python_enabled=True))
        files = service.general.files("c1")
        files.write("research.py", b"print(42)")

        async def execute(*_):
            if cancel:
                raise asyncio.CancelledError()
            raise ToolException("研究脚本超时")

        monkeypatch.setattr("tide_agent.script_tools.execute_research", execute)
        tool = next(
            tool
            for tool in script_tools(service.business, service.general, "c1", "task1")
            if tool.name == "run_research_script"
        )
        if cancel:
            with pytest.raises(asyncio.CancelledError):
                await tool.ainvoke({"script": "research.py"})
        else:
            assert "超时" in await tool.ainvoke({"script": "research.py"})
        record = next(
            file for file in files.list() if file.name.endswith("/status.json")
        )
        assert json.loads(files.read(record.name))["status"] == (
            "stopped" if cancel else "failed"
        )


async def test_local_research_artifacts_timeout_and_input_copy(tmp_path):
    (tmp_path / "bars.csv").write_text("close\n100\n110\n105\n")
    result, outputs = await execute_research(
        "import pandas as pd\nimport matplotlib.pyplot as plt\ndf=pd.read_csv(INPUT_DIR / 'bars.csv')\ndf['return']=df.close.pct_change()\ndf.to_csv(OUTPUT_DIR / 'results.csv',index=False)\ndf.close.plot()\nplt.savefig(OUTPUT_DIR / 'chart.png')\nprint('rows',len(df))\n(INPUT_DIR / 'bars.csv').write_text('changed copy')",
        tmp_path,
        30,
    )
    assert result["exit_code"] == 0 and "rows 3" in result["stdout"]
    assert outputs["chart.png"].startswith(b"\x89PNG")
    assert "0.1" in outputs["results.csv"].decode()
    assert (tmp_path / "bars.csv").read_text() == "close\n100\n110\n105\n"
    with pytest.raises(ToolException, match="超过 1 秒"):
        await execute_research("while True: pass", tmp_path, 1)


async def test_local_failure_returns_exit_code_and_partial_outputs(tmp_path):
    result, outputs = await execute_research(
        "(OUTPUT_DIR / 'partial.txt').write_text('saved')\nraise ValueError('test failure')",
        tmp_path,
        10,
    )
    assert result["exit_code"] != 0
    assert "test failure" in result["stderr"]
    assert outputs == {"partial.txt": b"saved"}
