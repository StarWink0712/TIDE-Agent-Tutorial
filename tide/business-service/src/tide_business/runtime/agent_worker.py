"""Own the independent Agent worker without importing its model dependencies."""

# 学习入口：第 02 章。业务服务启动和管理独立 Agent 子进程，双方走本机 HTTP。
# 这样业务环境不必 import 模型框架；源码安装时两个服务使用各自的虚拟环境。
# 此处只管理服务进程，不是调度每条用户任务；任务调度在 Agent 的 task_queue.py。

import asyncio
import importlib.util
import json
import logging
import secrets
import shutil
import subprocess
import sys
from pathlib import Path
from time import monotonic

import httpx

from tide_business.runtime.paths import AppPaths
from tide_business.runtime.settings import Settings

logger = logging.getLogger(__name__)


class AgentWorker:
    def __init__(self, paths: AppPaths, settings: Settings) -> None:
        self.paths = paths
        self.settings = settings
        self.process: asyncio.subprocess.Process | None = None
        self.token = ""
        self.origin = f"http://127.0.0.1:{settings.port + 1}"

    def executable(self) -> str | None:
        if self.settings.agent_python:
            return self.settings.agent_python
        if importlib.util.find_spec("tide_agent") is not None:
            return sys.executable
        # Source checkout uses the sibling service's isolated environment.
        project = Path(__file__).resolve().parents[3].parent / "agent-service"
        candidate = (
            project
            / ".venv"
            / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
        )
        if (project / "src/tide_agent").is_dir() and candidate.is_file():
            return str(candidate)
        return None

    def command(self) -> list[str] | None:
        executable = self.executable()
        if executable:
            return [executable, "-m", "tide_agent.cli"]
        uv = shutil.which("uv")
        if uv is None:
            return None
        try:
            result = subprocess.run(
                [uv, "tool", "dir"],
                capture_output=True,
                text=True,
                check=True,
                timeout=5,
            )
        except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            logger.warning("agent_environment_lookup_failed")
            return None
        # Launch Python directly: Windows console shims can create another PID.
        python = (
            Path(result.stdout.strip())
            / "tide-agent"
            / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
        )
        return [str(python), "-m", "tide_agent.cli"] if python.is_file() else None

    async def start(self) -> None:
        command = self.command()
        if command is None or self.settings.port == 65535:
            return
        try:
            self.process = await asyncio.create_subprocess_exec(
                *command,
                "start",
                "--data-dir",
                str(self.paths.data),
                "--port",
                str(self.settings.port + 1),
                "--business-port",
                str(self.settings.port),
            )
            deadline = monotonic() + 30
            async with httpx.AsyncClient(timeout=1, trust_env=False) as client:
                while self.process.returncode is None and monotonic() < deadline:
                    control_path = self.paths.data / "agent-runtime.json"
                    if control_path.exists():
                        try:
                            control = json.loads(control_path.read_text())
                        except json.JSONDecodeError:
                            control = {}
                        if control.get("pid") == self.process.pid:
                            try:
                                response = await client.get(f"{self.origin}/healthz")
                                if response.status_code == 200:
                                    self.token = control["token"]
                                    return
                            except httpx.HTTPError:
                                pass
                    await asyncio.sleep(0.1)
            await self.close()
            logger.warning("agent_worker_not_ready")
        except OSError:
            logger.warning("agent_worker_start_failed")

    @property
    def ready(self) -> bool:
        return bool(self.process and self.process.returncode is None and self.token)

    def permits_read(self, method: str, path: str, authorization: str) -> bool:
        # Agent 反向查询业务数据时走这个授权清单。令牌正确还不够，方法和路径也要匹配。
        # 新增业务工具时要同时检查这里，否则模型看得到工具却会在实际请求时被拒绝。
        return (
            self.ready
            and (method, path)
            in {
                ("GET", "/api/v1/instruments"),
                ("GET", "/api/v1/instruments/detail"),
                ("GET", "/api/v1/instruments/calendar"),
                ("GET", "/api/v1/market/quotes"),
                ("GET", "/api/v1/history/bars"),
                ("GET", "/api/v1/analytics/indicators"),
                ("POST", "/api/v1/analytics/indicators/query"),
                ("POST", "/api/v1/history/range"),
                ("POST", "/api/v1/analytics/comparisons"),
                ("POST", "/api/v1/analytics/spreads"),
                ("POST", "/api/v1/research/query"),
                ("POST", "/api/v1/research/term-structure"),
            }
            and secrets.compare_digest(authorization, f"Bearer {self.token}")
        )

    async def close(self) -> None:
        self.token = ""
        if self.process and self.process.returncode is None:
            try:
                self.process.terminate()
            except ProcessLookupError:
                pass
            try:
                await asyncio.wait_for(self.process.wait(), timeout=10)
            except TimeoutError:
                self.process.kill()
                await self.process.wait()
        self.process = None
