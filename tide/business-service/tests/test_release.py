import json
import runpy
import subprocess
from pathlib import Path
from zipfile import ZipFile

import pytest


def builder():
    return runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "scripts" / "build_release.py")
    )["build_release"]


def fixture_project(tmp_path):
    project = tmp_path / "business-service"
    web = project / "src" / "tide_business" / "web"
    web.mkdir(parents=True)
    (web / "index.html").write_text("<html></html>")
    (project / "pyproject.toml").write_text(
        '[project]\nname = "tide-local"\nversion = "0.1.0"\n'
    )
    (project / "scripts").mkdir()
    (project / "scripts/install_bundle.py").write_text("# installer")
    agent = tmp_path / "agent-service"
    agent.mkdir()
    (agent / "pyproject.toml").write_text(
        '[project]\nname = "tide-agent"\nversion = "0.1.0"\n'
    )
    (tmp_path / "INSTALL.md").write_text("uv run --no-project --python 3.12 install.py")
    return project


def test_release_uses_locked_runtime_constraints_and_reuses_frontend(
    tmp_path, monkeypatch
):
    project = fixture_project(tmp_path)
    destination = tmp_path / "release"
    commands = []
    monkeypatch.setattr("shutil.which", lambda _: "/tools/uv")

    def run(args, **kwargs):
        commands.append((args, kwargs))
        component = "business" if kwargs["cwd"] == project else "agent"
        if args[1] == "export":
            Path(args[args.index("--output-file") + 1]).write_text("dependency==1.0")
        if args[1] == "build":
            name = "tide_local" if component == "business" else "tide_agent"
            wheel = (
                Path(args[args.index("--out-dir") + 1])
                / f"{name}-0.1.0-py3-none-any.whl"
            )
            with ZipFile(wheel, "w") as archive:
                archive.writestr(f"tide_{component}/__init__.py", "")
        return subprocess.CompletedProcess(args, 0)

    monkeypatch.setattr(subprocess, "run", run)
    builder()(project, destination, reuse_frontend=True)
    assert len(commands) == 4
    export, options = commands[0]
    assert options["cwd"] == project and options["check"]
    assert "--locked" in export and "--no-dev" in export
    assert "--no-emit-project" in export and "--no-hashes" in export
    assert export[export.index("--extra") + 1] == "market"
    assert "--upgrade" not in export
    assert "--extra" not in commands[2][0]
    manifest = json.loads((destination / "release.json").read_text())
    assert set(manifest) == {"business", "agent"}
    for component in manifest.values():
        assert (destination / component["wheel"]).is_file()
        assert (destination / component["constraints"]).is_file()
    assert "install.py" in (destination / "INSTALL.md").read_text()
    assert (destination / "install.py").is_file()
    assert not list(tmp_path.glob(".tide-release-*"))


@pytest.mark.parametrize(
    "filename",
    [
        "tide_agent/.claude/settings.local.json",
        "tide_agent/history.db",
        "tide_agent/__pycache__/cli.pyc",
        "../secrets.py",
    ],
)
def test_wheel_rejects_non_public_files(tmp_path, filename):
    audit = runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "scripts/build_release.py")
    )["audit_wheel"]
    wheel = tmp_path / "test.whl"
    with ZipFile(wheel, "w") as archive:
        archive.writestr(filename, "private")
    with pytest.raises(RuntimeError):
        audit(wheel, "tide_agent")


def test_installer_uses_separate_environments_and_pinned_constraints(
    tmp_path, monkeypatch
):
    install = runpy.run_path(
        str(Path(__file__).resolve().parents[1] / "scripts/install_bundle.py")
    )["install"]
    manifest = {}
    for component, name in (("business", "tide-local"), ("agent", "tide-agent")):
        manifest[component] = {
            "name": name,
            "wheel": f"{name}.whl",
            "constraints": f"{component}.txt",
        }
        (tmp_path / f"{name}.whl").touch()
        (tmp_path / f"{component}.txt").touch()
    (tmp_path / "release.json").write_text(json.dumps(manifest))
    commands = []
    monkeypatch.setattr("shutil.which", lambda _: "/tools/uv")
    monkeypatch.setattr(subprocess, "run", lambda args, **kwargs: commands.append(args))
    install(tmp_path)
    assert len(commands) == 2
    assert commands[0][-1].endswith("tide-agent.whl")
    assert commands[1][-1].endswith("tide-local.whl[market]")
    for command in commands:
        assert command[1:3] == ["tool", "install"]
        assert "--constraints" in command and "--reinstall-package" in command
    (tmp_path / "tide-local.whl").unlink()
    commands.clear()
    with pytest.raises(RuntimeError, match="不完整"):
        install(tmp_path)
    assert not commands


def test_release_requires_frontend_and_stops_after_command_failure(
    tmp_path, monkeypatch
):
    project = fixture_project(tmp_path)
    destination = tmp_path / "release"
    monkeypatch.setattr("shutil.which", lambda _: "/tools/uv")
    entry = project / "src" / "tide_business" / "web" / "index.html"
    entry.unlink()
    with pytest.raises(RuntimeError, match="前端"):
        builder()(project, destination, reuse_frontend=True)
    entry.write_text("<html></html>")
    commands = []

    def failed(args, **kwargs):
        commands.append(args)
        raise subprocess.CalledProcessError(1, args)

    monkeypatch.setattr(subprocess, "run", failed)
    with pytest.raises(subprocess.CalledProcessError):
        builder()(project, destination, reuse_frontend=False)
    assert len(commands) == 1 and commands[0][1].endswith("build_frontend.py")
    assert not (destination / "INSTALL.md").exists()


def test_existing_release_is_preserved_and_export_failure_leaves_no_partial_release(
    tmp_path, monkeypatch
):
    project = fixture_project(tmp_path)
    destination = tmp_path / "release"
    monkeypatch.setattr("shutil.which", lambda _: "/tools/uv")
    destination.mkdir()
    (destination / "INSTALL.md").write_text("previous release")
    with pytest.raises(RuntimeError, match="产物目录已存在"):
        builder()(project, destination, reuse_frontend=True)
    assert (destination / "INSTALL.md").read_text() == "previous release"

    def failed(args, **kwargs):
        raise subprocess.CalledProcessError(1, args)

    monkeypatch.setattr(subprocess, "run", failed)
    next_release = tmp_path / "next-release"
    with pytest.raises(subprocess.CalledProcessError):
        builder()(project, next_release, reuse_frontend=True)
    assert not next_release.exists()
    assert not list(tmp_path.glob(".tide-release-*"))
