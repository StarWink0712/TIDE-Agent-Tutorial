"""Verify a release in temporary tool/data directories without real credentials."""

import argparse
import http.cookiejar
import json
import os
import re
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path


def free_ports() -> int:
    for _ in range(20):
        with socket.socket() as business, socket.socket() as agent:
            business.bind(("127.0.0.1", 0))
            port = business.getsockname()[1]
            if port == 65535:
                continue
            try:
                agent.bind(("127.0.0.1", port + 1))
            except OSError:
                continue
            return port
    raise RuntimeError("无法分配两个相邻的本地测试端口。")


def verify(bundle: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="tide-install-check-") as temporary:
        root = Path(temporary)
        env = os.environ.copy()
        env.update(
            {
                "UV_TOOL_DIR": str(root / "tools"),
                "UV_TOOL_BIN_DIR": str(root / "bin"),
                "PATH": str(root / "bin") + os.pathsep + env.get("PATH", ""),
            }
        )
        subprocess.run(
            [sys.executable, str(bundle / "install.py")], env=env, cwd=root, check=True
        )
        tide = root / "bin" / ("tide.exe" if os.name == "nt" else "tide")
        subprocess.run([str(tide), "--version"], env=env, cwd=root, check=True)
        agent_python = (
            root
            / "tools/tide-agent"
            / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        )
        subprocess.run(
            [
                str(agent_python),
                "-I",
                "-c",
                """
import asyncio, tempfile
from pathlib import Path
from tide_agent.tools.research_runner import execute_research
with tempfile.TemporaryDirectory() as directory:
    workspace = Path(directory)
    (workspace / 'bars.csv').write_text('close\\n100\\n110\\n')
    code = "import pandas as pd\\nimport matplotlib.pyplot as plt\\nimport openpyxl\\ndf = pd.read_csv(INPUT_DIR / 'bars.csv')\\ndf.to_csv(OUTPUT_DIR / 'result.csv', index=False)\\ndf.close.plot()\\nplt.savefig(OUTPUT_DIR / 'chart.png')\\n"
    result, outputs = asyncio.run(execute_research(code, workspace, 30))
    assert result['exit_code'] == 0, result['stderr']
    assert outputs['chart.png'].startswith(b'\\x89PNG')
    assert b'110' in outputs['result.csv']
print('Python research execution ready.')
""",
            ],
            env=env,
            cwd=root,
            check=True,
        )
        port = free_ports()
        data = root / "data"
        with (root / "server.log").open("w+", encoding="utf-8") as log:
            process = subprocess.Popen(
                [
                    str(tide),
                    "start",
                    "--no-browser",
                    "--data-dir",
                    str(data),
                    "--port",
                    str(port),
                ],
                env=env,
                cwd=root,
                stdout=log,
                stderr=subprocess.STDOUT,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP
                if os.name == "nt"
                else 0,
            )
            try:
                origin = f"http://127.0.0.1:{port}"
                client = urllib.request.build_opener(
                    urllib.request.ProxyHandler({}),
                    urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
                )
                deadline = time.monotonic() + 60
                while True:
                    if process.poll() is not None:
                        raise RuntimeError("已安装服务在启动时退出。")
                    try:
                        with client.open(f"{origin}/healthz", timeout=2) as response:
                            assert response.status == 200
                        break
                    except (urllib.error.URLError, TimeoutError):
                        if time.monotonic() >= deadline:
                            raise RuntimeError("已安装服务启动超时。") from None
                        time.sleep(0.2)
                control = json.loads(
                    (data / "runtime.json").read_text(encoding="utf-8")
                )
                with client.open(
                    urllib.request.Request(
                        f"{origin}/api/v1/session/launch",
                        data=b"",
                        headers={"X-Tide-Launcher": control["launcher_token"]},
                    ),
                    timeout=5,
                ) as response:
                    token = json.load(response)["token"]
                with client.open(
                    urllib.request.Request(
                        f"{origin}/api/v1/session",
                        data=json.dumps({"token": token}).encode(),
                        headers={"Content-Type": "application/json", "Origin": origin},
                    ),
                    timeout=5,
                ) as response:
                    assert response.status == 204
                for path in ("/api/v1/system/status", "/api/v1/agent/status"):
                    with client.open(f"{origin}{path}", timeout=10) as response:
                        assert json.load(response)["status"] == "ready"
                with client.open(f"{origin}/assistant", timeout=5) as response:
                    html = response.read().decode()
                    assert '<div id="root">' in html
                assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"', html)
                assert assets, "安装包缺少前端静态资源。"
                for asset in assets:
                    with client.open(f"{origin}{asset}", timeout=5) as response:
                        assert response.status == 200
            except Exception:
                log.seek(0)
                print(log.read(), file=sys.stderr)
                raise
            finally:
                if process.poll() is None:
                    process.send_signal(
                        signal.CTRL_BREAK_EVENT if os.name == "nt" else signal.SIGINT
                    )
                    try:
                        process.wait(timeout=20)
                    except subprocess.TimeoutExpired:
                        if os.name == "nt":
                            subprocess.run(
                                ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                                check=False,
                            )
                        else:
                            process.kill()
                        process.wait()
            assert not (data / "agent-runtime.json").exists(), "Agent 未正常退出。"
            assert not (data / "runtime.json").exists(), "业务服务未正常退出。"
            print(
                "安装验收通过：CLI、前端资源、本地会话、业务服务、Agent 服务与退出清理。"
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="隔离安装并验证 TIDE 发行包")
    parser.add_argument("bundle", type=Path)
    verify(parser.parse_args().bundle.resolve())
