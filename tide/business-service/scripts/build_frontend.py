"""Build and include frontend assets in the installable Python package."""

import shutil
import subprocess
from pathlib import Path

project = Path(__file__).resolve().parents[1]
frontend = project.parent / "frontend"
npm = shutil.which("npm")
if npm is None:
    raise RuntimeError("找不到 npm，请安装 Node.js 24 LTS。")
subprocess.run([npm, "run", "build"], cwd=frontend, check=True)
destination = project / "src" / "tide_business" / "web"
if destination.exists():
    shutil.rmtree(destination)
shutil.copytree(frontend / "dist", destination)
