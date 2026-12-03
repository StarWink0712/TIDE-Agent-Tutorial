import asyncio
import json
import sys
from pathlib import Path

import psutil
import pytest

from tide_agent.tools.python_runner import run_python
from tide_agent.tools.research_runner import execute_research


async def test_local_python_environment_and_input_snapshot(tmp_path, monkeypatch):
    monkeypatch.setenv("MODEL_API_KEY", "test-only-secret")
    monkeypatch.setenv("PYTHONPATH", "/not-a-module-path")
    (tmp_path / "input.txt").write_text("source")
    result = await run_python(
        "import json, os, sys\n"
        "print(json.dumps({'prefix': sys.prefix, 'secret': os.environ.get('MODEL_API_KEY'), "
        "'pythonpath': os.environ.get('PYTHONPATH'), 'cwd': str(OUTPUT_DIR), "
        "'text': (INPUT_DIR / 'input.txt').read_text()}))\n"
        "(INPUT_DIR / 'input.txt').write_text('copy')",
        tmp_path,
    )
    assert result["exit_code"] == 0
    actual = json.loads(result["stdout"])
    assert actual["prefix"] == sys.prefix
    assert actual["secret"] is None and actual["pythonpath"] is None
    assert actual["text"] == "source"
    assert (tmp_path / "input.txt").read_text() == "source"
    assert not Path(actual["cwd"]).exists()


async def test_output_is_bounded_and_unicode_is_preserved(tmp_path):
    result = await run_python("print('研究结果')\nprint('x' * 50000)", tmp_path)
    assert result["exit_code"] == 0 and result["truncated"] is True
    assert str(result["stdout"]).startswith("研究结果")
    assert len(str(result["stdout"]).encode()) == 40_000


async def test_cancelling_research_stops_script_and_children(tmp_path):
    marker = tmp_path / "started.json"
    task = asyncio.create_task(
        execute_research(
            "import subprocess, sys, time, os, json\nfrom pathlib import Path\n"
            "child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
            f"Path({str(marker)!r}).write_text(json.dumps([os.getpid(), child.pid]))\n"
            "time.sleep(60)",
            tmp_path,
            15,
        )
    )
    try:
        async with asyncio.timeout(10):
            while not marker.exists():
                await asyncio.sleep(0.02)
        pids = json.loads(marker.read_text())
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    for pid in pids:
        assert (
            not psutil.pid_exists(pid)
            or psutil.Process(pid).status() == psutil.STATUS_ZOMBIE
        )


async def test_normal_exit_cleans_up_background_children(tmp_path):
    result = await run_python(
        "import subprocess, sys\n"
        "child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])\n"
        "print(child.pid)",
        tmp_path,
    )
    assert result["exit_code"] == 0
    pid = int(result["stdout"])
    assert (
        not psutil.pid_exists(pid)
        or psutil.Process(pid).status() == psutil.STATUS_ZOMBIE
    )
