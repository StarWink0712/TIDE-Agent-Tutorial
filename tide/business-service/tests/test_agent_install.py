import subprocess

import pytest

from tide_business.runtime.agent_worker import AgentWorker
from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings

discover = AgentWorker.command


@pytest.mark.parametrize(
    "platform, relative", [("darwin", "bin/python"), ("win32", "Scripts/python.exe")]
)
def test_installed_agent_uses_its_own_python(tmp_path, monkeypatch, platform, relative):
    python = tmp_path / "tide-agent" / relative
    python.parent.mkdir(parents=True)
    python.touch()
    worker = AgentWorker(AppPaths.resolve(tmp_path), Settings())
    monkeypatch.setattr(worker, "executable", lambda: None)
    monkeypatch.setattr("tide_business.runtime.agent_worker.sys.platform", platform)
    monkeypatch.setattr("shutil.which", lambda _: "/tools/uv")
    monkeypatch.setattr(
        subprocess,
        "run",
        lambda *args, **kwargs: subprocess.CompletedProcess(
            args, 0, str(tmp_path) + "\n"
        ),
    )
    assert discover(worker) == [str(python), "-m", "tide_agent.cli"]
    python.unlink()
    assert discover(worker) is None


def test_explicit_agent_interpreter_wins_without_uv(tmp_path, monkeypatch):
    worker = AgentWorker(
        AppPaths.resolve(tmp_path), Settings(agent_python="custom-python")
    )
    monkeypatch.setattr("shutil.which", lambda _: None)
    assert discover(worker) == ["custom-python", "-m", "tide_agent.cli"]
