"""Execute research code with the Agent's Python environment on the local machine."""

# 学习入口：第 07 章。运行实际 Python 子进程，使用 Agent 自己的解释器和依赖。
# 临时输入副本、精简环境变量、超时和进程清理用于管理执行，不是操作系统沙箱；
# 脚本仍具有当前用户的主机文件/网络权限。不要把 -I 或提示词理解为权限隔离。

import asyncio
import os
import shutil
import signal
import sys
import tempfile
from contextlib import suppress
from pathlib import Path

import psutil
from langchain_core.tools import ToolException

slots = asyncio.Semaphore(2)
BOOTSTRAP = """
import sys
from pathlib import Path
import psutil
inputs, outputs, source = map(Path, sys.argv[1:])
sys.argv = [str(source)]
try:
    exec(compile(source.read_text(encoding="utf-8"), str(source), "exec"), {
        "__name__": "__main__", "__file__": str(source),
        "INPUT_DIR": inputs, "OUTPUT_DIR": outputs,
    })
finally:
    children = psutil.Process().children(recursive=True)
    for child in children:
        try:
            child.kill()
        except psutil.NoSuchProcess:
            pass
    psutil.wait_procs(children, timeout=3)
"""


async def capture(stream: asyncio.StreamReader) -> tuple[str, bool]:
    # 到达显示上限后仍继续排空管道，否则输出很多的脚本可能因管道满而阻塞。
    kept = bytearray()
    truncated = False
    while chunk := await stream.read(65536):
        room = max(0, 40_000 - len(kept))
        kept.extend(chunk[:room])
        truncated |= len(chunk) > room
    return kept.decode("utf-8", errors="replace"), truncated


async def stop_process_tree(process: asyncio.subprocess.Process) -> None:
    children: list[psutil.Process] = []
    with suppress(psutil.NoSuchProcess):
        children = psutil.Process(process.pid).children(recursive=True)
        for child in children:
            with suppress(psutil.NoSuchProcess):
                child.kill()
    if os.name == "posix":
        # The group remains addressable if the script exits before its children.
        with suppress(ProcessLookupError):
            os.killpg(process.pid, signal.SIGKILL)
    elif process.returncode is None:
        with suppress(ProcessLookupError):
            process.kill()
    await process.wait()
    if children:
        await asyncio.to_thread(psutil.wait_procs, children, timeout=3)


async def execute_python(
    code: str, workspace: Path, output: Path, timeout: int
) -> dict[str, str | int | bool]:
    async with slots:
        root = output.parent
        inputs = root / "inputs"
        workspace.mkdir(parents=True, exist_ok=True, mode=0o700)
        shutil.copytree(workspace, inputs, symlinks=True)
        output.mkdir()
        temporary = root / "tmp"
        temporary.mkdir()
        source = root / "script.py"
        source.write_text(code, encoding="utf-8")
        # Do not pass model credentials or the service's environment to the script.
        environment = {
            name: value
            for name, value in os.environ.items()
            if name.upper()
            in {"PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "LANG", "LC_ALL", "TZ"}
        }
        environment.update(
            {
                "HOME": str(temporary),
                "USERPROFILE": str(temporary),
                "TMPDIR": str(temporary),
                "TEMP": str(temporary),
                "TMP": str(temporary),
                "MPLCONFIGDIR": str(temporary / "matplotlib"),
                "MPLBACKEND": "Agg",
                "TIDE_INPUT_DIR": str(inputs),
                "TIDE_OUTPUT_DIR": str(output),
            }
        )
        # -I 减少解释器对用户环境的依赖，-u 让日志及时输出。
        # BOOTSTRAP 注入 INPUT_DIR / OUTPUT_DIR，脚本无需猜测临时目录的真实路径。
        process = await asyncio.create_subprocess_exec(
            sys.executable,
            "-I",
            "-u",
            "-X",
            "utf8",
            "-c",
            BOOTSTRAP,
            str(inputs),
            str(output),
            str(source),
            cwd=output,
            env=environment,
            start_new_session=os.name == "posix",
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )

        async def communicate() -> dict[str, str | int | bool]:
            assert process.stdout is not None and process.stderr is not None
            out, err, status = await asyncio.gather(
                capture(process.stdout), capture(process.stderr), process.wait()
            )
            return {
                "stdout": out[0],
                "stderr": err[0],
                "exit_code": status,
                "truncated": out[1] or err[1],
            }

        try:
            return await asyncio.wait_for(communicate(), timeout)
        finally:
            # 超时、取消、正常结束都清理后代进程，不能只停止等待结果的协程。
            await stop_process_tree(process)


async def run_python(code: str, workspace: Path) -> dict[str, str | int | bool]:
    with tempfile.TemporaryDirectory(prefix="tide-python-") as directory:
        try:
            return await execute_python(
                code, workspace, Path(directory) / "outputs", 30
            )
        except TimeoutError:
            raise ToolException("Python 执行超过 30 秒，已停止。") from None
