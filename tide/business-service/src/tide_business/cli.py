"""Installable local application entry point."""

import argparse
import json
import socket
import sqlite3
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

import uvicorn
from filelock import FileLock, Timeout
from pydantic import ValidationError

from tide_business import __version__
from tide_business.app import create_app
from tide_business.runtime.backups import create_backup, restore_backup
from tide_business.runtime.local_access import LocalAccess
from tide_business.runtime.logging import configure_logging
from tide_business.runtime.settings import load_settings


def open_running(data_dir: Path | None) -> None:
    paths, _ = load_settings(data_dir)
    if not paths.control_file.exists():
        raise RuntimeError("TIDE 尚未启动，请先运行 tide start。")
    control = json.loads(paths.control_file.read_text(encoding="utf-8"))
    origin = f"http://127.0.0.1:{control['port']}"
    request = urllib.request.Request(
        f"{origin}/api/v1/session/launch",
        data=b"",
        headers={"X-Tide-Launcher": control["launcher_token"]},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        token = json.load(response)["token"]
    webbrowser.open(f"{origin}/#tide_token={token}")


def start(data_dir: Path | None, port: int | None, no_browser: bool, dev: bool) -> int:
    paths, settings = load_settings(data_dir, port, dev)
    paths.ensure()
    configure_logging(paths.logs)
    access = LocalAccess()
    app = create_app(settings=settings, paths=paths, access=access)
    config = uvicorn.Config(
        app, host="127.0.0.1", port=settings.port, access_log=False, ws_max_size=65536
    )
    server = uvicorn.Server(config)
    stopped = threading.Event()

    def launch_when_ready() -> None:
        while not stopped.wait(0.05):
            if server.started:
                if not no_browser:
                    webbrowser.open(
                        f"{settings.origin}/#tide_token={access.issue_bootstrap()}"
                    )
                return

    # Bind before opening the database, so a port conflict cannot leave a second writer.
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind(("127.0.0.1", settings.port))
        listener.listen(128)
        thread = threading.Thread(target=launch_when_ready, daemon=True)
        thread.start()
        print(f"TIDE {__version__}: {settings.origin} (Ctrl+C 停止)")
        if no_browser:
            print("运行 tide open 可打开已认证的浏览器窗口。")
        try:
            server.run(sockets=[listener])
        except KeyboardInterrupt:
            # Uvicorn re-raises SIGINT after completing its graceful shutdown.
            pass
        finally:
            stopped.set()
            thread.join(timeout=1)
    return 0 if server.started else 1


def main() -> int:
    parser = argparse.ArgumentParser(prog="tide", description="TIDE 本地期货研究工作台")
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="command", required=True)
    setup_parser = commands.add_parser("setup", help="初始化本地配置")
    start_parser = commands.add_parser("start", help="启动本地 Web 与业务服务")
    open_parser = commands.add_parser("open", help="打开正在运行的 TIDE")
    backup_parser = commands.add_parser("backup", help="备份本地业务数据库")
    restore_parser = commands.add_parser(
        "restore", help="从备份恢复业务数据库（需停止服务）"
    )
    for command in (
        setup_parser,
        start_parser,
        open_parser,
        backup_parser,
        restore_parser,
    ):
        command.add_argument("--data-dir", type=Path, help="独立数据目录")
    backup_parser.add_argument(
        "--output", type=Path, help="备份目标文件，不能覆盖已有文件"
    )
    restore_parser.add_argument("--backup", type=Path, required=True, help="备份文件")
    restore_parser.add_argument(
        "--confirm-replace", action="store_true", help="确认替换业务数据库内容"
    )
    start_parser.add_argument("--port", type=int)
    start_parser.add_argument("--no-browser", action="store_true")
    start_parser.add_argument(
        "--dev", action="store_true", help="允许本机 Vite 开发来源"
    )
    args = parser.parse_args()
    try:
        if args.command == "setup":
            paths, settings = load_settings(args.data_dir)
            paths.ensure()
            with FileLock(paths.data / "business.lock", timeout=0):
                config_file = paths.config / "config.toml"
                if not config_file.exists():
                    config_file.write_text(
                        f"port = {settings.port}\n", encoding="utf-8"
                    )
            print(f"配置: {paths.config}\n数据: {paths.data}")
            return 0
        if args.command == "open":
            open_running(args.data_dir)
            return 0
        if args.command == "backup":
            paths, _ = load_settings(args.data_dir)
            print(f"业务备份：{create_backup(paths, args.output)}")
            return 0
        if args.command == "restore":
            if not args.confirm_replace:
                raise RuntimeError("恢复会替换业务数据；确认后请加 --confirm-replace。")
            paths, _ = load_settings(args.data_dir)
            previous = restore_backup(paths, args.backup)
            print("业务数据库已恢复，下次启动时自动检查迁移版本。")
            if previous is not None:
                print(f"恢复前备份：{previous}")
            return 0
        return start(args.data_dir, args.port, args.no_browser, args.dev)
    except (
        OSError,
        RuntimeError,
        Timeout,
        ValidationError,
        urllib.error.URLError,
        sqlite3.Error,
    ) as exc:
        print(f"TIDE: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
