"""Run local research scripts and collect bounded result files."""

import stat
import tempfile
from pathlib import Path

from langchain_core.tools import ToolException

from tide_agent.tools.python_runner import execute_python
from tide_agent.tools.workspace import EXTENSIONS, MAX_FILE_BYTES

MAX_OUTPUT = 20_000_000


def collect_outputs(directory: Path) -> dict[str, bytes]:
    # 输出文件也是输入边界：脚本可能生成链接、超大文件或大量文件。
    # 只收集允许的普通文件，再由 script_tools.py 保存到对话的 runs 目录。
    result: dict[str, bytes] = {}
    size = 0
    for index, path in enumerate(directory.rglob("*")):
        if index >= 128:
            raise ToolException("输出目录条目超过128个。")
        relative = path.relative_to(directory)
        if "\\" in relative.as_posix() or any(
            part.startswith(".") for part in relative.parts
        ):
            raise ToolException("输出文件路径无效。")
        info = path.lstat()
        if stat.S_ISDIR(info.st_mode):
            continue
        if (
            not stat.S_ISREG(info.st_mode)
            or info.st_nlink > 1
            or path.suffix.lower() not in EXTENSIONS
        ):
            raise ToolException("输出只接受普通文档、数据、脚本和PNG文件，不接受链接。")
        size += info.st_size
        if info.st_size > MAX_FILE_BYTES or size > MAX_OUTPUT or len(result) >= 20:
            raise ToolException("输出最多20个文件，每个5MB、合计20MB。")
        result[relative.as_posix()] = path.read_bytes()
    return result


async def execute_research(
    code: str, workspace: Path, timeout: int
) -> tuple[dict[str, str | int | bool], dict[str, bytes]]:
    with tempfile.TemporaryDirectory(prefix="tide-research-") as directory:
        output = Path(directory) / "outputs"
        try:
            result = await execute_python(code, workspace, output, timeout)
        except TimeoutError:
            raise ToolException(f"研究脚本超过 {timeout} 秒，已停止。") from None
        return result, collect_outputs(output)
