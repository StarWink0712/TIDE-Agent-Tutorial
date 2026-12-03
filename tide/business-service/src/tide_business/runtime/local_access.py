"""Per-run local sessions and one-time browser launch tokens."""

import json
import os
import secrets
import time
from pathlib import Path
from threading import Lock


class LocalAccess:
    def __init__(self) -> None:
        self.launcher_token = secrets.token_urlsafe(32)
        self.cookie_name = f"tide_session_{secrets.token_hex(4)}"
        self._bootstrap: dict[str, float] = {}
        self._sessions: dict[str, float] = {}
        self._lock = Lock()

    def issue_bootstrap(self) -> str:
        with self._lock:
            now = time.monotonic()
            self._bootstrap = {
                key: end for key, end in self._bootstrap.items() if end > now
            }
            token = secrets.token_urlsafe(32)
            self._bootstrap[token] = now + 300
            return token

    def exchange(self, token: str) -> str | None:
        with self._lock:
            now = time.monotonic()
            if self._bootstrap.pop(token, 0) <= now:
                return None
            self._sessions = {
                key: end for key, end in self._sessions.items() if end > now
            }
            session = secrets.token_urlsafe(32)
            self._sessions[session] = now + 12 * 60 * 60
            return session

    def authenticated(self, session: str | None) -> bool:
        return session is not None and self._sessions.get(session, 0) > time.monotonic()

    def is_launcher(self, token: str) -> bool:
        return secrets.compare_digest(token, self.launcher_token)

    def write_control(self, path: Path, port: int) -> None:
        """Write a private, temporary control credential for `tide open`."""
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        if os.name != "nt":
            os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            json.dump({"port": port, "launcher_token": self.launcher_token}, stream)
