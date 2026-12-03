"""Install both wheels from a release bundle without Node.js or shared dependencies."""

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path


def install(bundle: Path) -> None:
    uv = shutil.which("uv")
    if uv is None:
        raise RuntimeError(
            "请先安装 uv：https://docs.astral.sh/uv/getting-started/installation/"
        )
    manifest = json.loads((bundle / "release.json").read_text(encoding="utf-8"))
    for component in ("agent", "business"):
        item = manifest[component]
        wheel = bundle / item["wheel"]
        constraints = bundle / item["constraints"]
        if not wheel.is_file() or not constraints.is_file():
            raise RuntimeError(f"发行包不完整：{component}")
    for component in ("agent", "business"):
        item = manifest[component]
        package = str(bundle / item["wheel"])
        if component == "business":
            package += "[market]"
        subprocess.run(
            [
                uv,
                "tool",
                "install",
                "--python",
                "3.12",
                "--reinstall-package",
                item["name"],
                "--constraints",
                str(bundle / item["constraints"]),
                package,
            ],
            check=True,
        )
    print("TIDE 和 Agent 已安装。运行 tide start 打开应用。")
    print("如终端找不到 tide，请运行 uv tool update-shell 后重新打开终端。")


def main() -> int:
    parser = argparse.ArgumentParser(description="安装 TIDE 本地发行包")
    parser.add_argument("--bundle", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    try:
        install(args.bundle.resolve())
    except (
        OSError,
        RuntimeError,
        ValueError,
        KeyError,
        subprocess.CalledProcessError,
    ) as error:
        print(f"安装失败：{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
