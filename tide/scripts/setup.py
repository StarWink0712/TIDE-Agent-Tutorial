"""Set up a source checkout on macOS or Windows with isolated service environments."""

import shutil
import subprocess
import sys
from pathlib import Path


def setup(root: Path) -> None:
    uv, npm = shutil.which("uv"), shutil.which("npm")
    if uv is None or npm is None:
        raise RuntimeError("请先安装 uv 和 Node.js 24 LTS，并将它们加入 PATH。")
    subprocess.run([npm, "ci"], cwd=root / "frontend", check=True)
    for project in ("agent-service", "business-service"):
        command = [
            uv,
            "sync",
            "--project",
            str(root / project),
            "--locked",
            "--no-dev",
            "--python",
            "3.12",
        ]
        if project == "business-service":
            command.extend(["--extra", "market"])
        subprocess.run(command, check=True)
    subprocess.run(
        [sys.executable, str(root / "business-service/scripts/build_frontend.py")],
        check=True,
    )
    print("准备完成。运行：uv run --project business-service --no-sync tide start")


if __name__ == "__main__":
    try:
        setup(Path(__file__).resolve().parents[1])
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        print(f"安装失败：{error}", file=sys.stderr)
        sys.exit(1)
