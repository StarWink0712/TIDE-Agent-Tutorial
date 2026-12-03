"""Build the frontend and both isolated service wheels as one install bundle."""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import tomllib
import zipfile
from pathlib import Path, PurePosixPath


def audit_wheel(wheel: Path, package: str) -> None:
    """Only ship Python sources, application assets and package metadata."""
    with zipfile.ZipFile(wheel) as archive:
        for entry in archive.infolist():
            path = PurePosixPath(entry.filename)
            if path.is_absolute() or any(part.startswith(".") for part in path.parts):
                raise RuntimeError(f"安装包包含非公开文件：{entry.filename}")
            if entry.is_dir():
                continue
            if path.parts[0].endswith(".dist-info"):
                continue
            if path.parts[0] == package and path.suffix == ".py":
                continue
            if (
                package == "tide_business"
                and path.parts[:2] == (package, "web")
                and path.suffix
                in {".html", ".js", ".css", ".svg", ".png", ".ico", ".woff", ".woff2"}
            ):
                continue
            raise RuntimeError(f"安装包包含未声明文件：{entry.filename}")


def build_release(project: Path, destination: Path, *, reuse_frontend: bool) -> None:
    uv = shutil.which("uv")
    if uv is None:
        raise RuntimeError("找不到 uv，请先安装 uv 并将其加入 PATH。")
    if destination.exists():
        raise RuntimeError(
            "产物目录已存在，请使用新的 --output-dir，避免混用不同批次。"
        )
    root = project.parent
    agent = root / "agent-service"
    if not (agent / "pyproject.toml").is_file():
        raise RuntimeError("缺少 agent-service，不能构建完整安装包。")
    if not reuse_frontend:
        subprocess.run(
            [sys.executable, str(project / "scripts/build_frontend.py")],
            cwd=project,
            check=True,
        )
    if not (project / "src/tide_business/web/index.html").is_file():
        raise RuntimeError("缺少已构建前端，请先运行 scripts/build_frontend.py。")

    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(
        prefix=".tide-release-", dir=destination.parent
    ) as temporary:
        staging = Path(temporary)
        manifest = {}
        for component, source, package in (
            ("business", project, "tide_business"),
            ("agent", agent, "tide_agent"),
        ):
            with (source / "pyproject.toml").open("rb") as stream:
                metadata = tomllib.load(stream)["project"]
            constraints = f"{component}-constraints.txt"
            export = [
                uv,
                "export",
                "--locked",
                "--no-dev",
                "--no-emit-project",
                "--no-hashes",
                "--no-header",
                "--no-annotate",
                "--output-file",
                str(staging / constraints),
            ]
            if component == "business":
                export.extend(["--extra", "market"])
            subprocess.run(export, cwd=source, check=True, stdout=subprocess.DEVNULL)
            subprocess.run(
                [uv, "build", "--wheel", "--out-dir", str(staging)],
                cwd=source,
                check=True,
            )
            filename = f"{metadata['name'].replace('-', '_')}-{metadata['version']}-py3-none-any.whl"
            audit_wheel(staging / filename, package)
            manifest[component] = {
                "name": metadata["name"],
                "version": metadata["version"],
                "wheel": filename,
                "constraints": constraints,
            }
        (staging / "release.json").write_text(
            json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
        )
        shutil.copy2(project / "scripts/install_bundle.py", staging / "install.py")
        shutil.copy2(root / "INSTALL.md", staging / "INSTALL.md")
        staging.rename(destination)
    print(f"安装产物：{destination}")


def main() -> int:
    project = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="构建 TIDE 本地安装包")
    parser.add_argument("--reuse-frontend", action="store_true", help="复用已构建前端")
    parser.add_argument(
        "--output-dir", type=Path, default=project.parent / "dist/release"
    )
    args = parser.parse_args()
    try:
        build_release(
            project, args.output_dir.resolve(), reuse_frontend=args.reuse_frontend
        )
    except (
        OSError,
        RuntimeError,
        zipfile.BadZipFile,
        subprocess.CalledProcessError,
    ) as error:
        print(f"构建失败：{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
