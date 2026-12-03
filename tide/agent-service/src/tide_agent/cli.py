"""Development worker entry; unified application launch is connected in A2."""

import argparse
import socket
import sys
from pathlib import Path

import uvicorn
from filelock import Timeout
from pydantic import ValidationError

from tide_agent.app import create_app
from tide_agent.runtime.paths import AgentPaths
from tide_agent.runtime.settings import Settings


def main() -> int:
    parser = argparse.ArgumentParser(prog="tide-agent")
    parser.add_argument("command", choices=["start"])
    parser.add_argument("--data-dir", type=Path)
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--business-port", type=int)
    args = parser.parse_args()
    try:
        settings = Settings(port=args.port, business_port=args.business_port)
        paths = AgentPaths.resolve(args.data_dir)
        app = create_app(paths, settings)
        server = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=settings.port, access_log=False)
        )
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
            listener.bind(("127.0.0.1", settings.port))
            listener.listen(128)
            print(f"TIDE Agent: {settings.origin}")
            try:
                server.run(sockets=[listener])
            except KeyboardInterrupt:
                pass
        return 0 if server.started else 1
    except (OSError, Timeout, ValidationError) as error:
        print(f"Agent 启动失败：{error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
