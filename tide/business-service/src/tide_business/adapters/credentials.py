"""Keep data credentials in memory or an operating-system credential store."""

from pathlib import Path
from typing import Literal

import keyring
from keyring.backend import KeyringBackend
from keyring.errors import KeyringError
from pydantic import BaseModel, ConfigDict

from tide_business.errors import BusinessError


class DataProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = ""
    remembered: bool = False


class Credentials:
    def __init__(self, config_dir: Path, backend: KeyringBackend | None = None) -> None:
        self.path = config_dir / "data-service.json"
        self.profile = (
            DataProfile.model_validate_json(self.path.read_text(encoding="utf-8"))
            if self.path.exists()
            else DataProfile()
        )
        self._password: str | None = None
        self._backend = backend
        self._storage: Literal["none", "session", "keyring"] = (
            "keyring" if self.profile.remembered else "none"
        )

    @property
    def storage(self) -> Literal["none", "session", "keyring"]:
        return self._storage

    def _system_backend(self) -> KeyringBackend | None:
        if self._backend is not None:
            return self._backend
        backend = keyring.get_keyring()
        if type(backend).__module__ not in {
            "keyring.backends.macOS",
            "keyring.backends.Windows",
            "keyring.backends.SecretService",
            "keyring.backends.kwallet",
        }:
            return None
        return backend

    def save(self, username: str, password: str, remember: bool) -> None:
        """Persist only non-sensitive profile metadata outside the OS store."""
        username = username.strip()
        if not username:
            raise BusinessError("VALIDATION_ERROR", "请输入快期账户。", 422)
        saved = False
        previous = self.profile
        backend = self._system_backend() if remember or previous.remembered else None
        if previous.remembered and backend is None:
            raise BusinessError(
                "CREDENTIALS_UNAVAILABLE",
                "无法访问已有的系统凭证，请解锁凭证库后重试。",
            )
        if backend is not None:
            if previous.remembered and (previous.username != username or not remember):
                try:
                    if backend.get_password("TIDE.data", previous.username) is not None:
                        backend.delete_password("TIDE.data", previous.username)
                except KeyringError:
                    raise BusinessError(
                        "CREDENTIALS_REMOVE_FAILED",
                        "无法确认旧凭证已移除，请检查系统凭证库后重试。",
                    ) from None
            if remember:
                try:
                    backend.set_password("TIDE.data", username, password)
                    saved = True
                except KeyringError:
                    if previous.remembered and previous.username == username:
                        raise BusinessError(
                            "CREDENTIALS_UNAVAILABLE",
                            "无法更新系统凭证库，请检查后重试。",
                        ) from None
        profile = DataProfile(username=username, remembered=saved)
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = self.path.with_suffix(".tmp")
        temporary.write_text(profile.model_dump_json(), encoding="utf-8")
        temporary.replace(self.path)
        self.profile = profile
        self._password = password
        self._storage = "keyring" if saved else "session"

    def read(self) -> tuple[str, str]:
        if self._password is not None:
            return self.profile.username, self._password
        if self.profile.remembered:
            backend = self._system_backend()
            if backend is not None:
                try:
                    password = backend.get_password("TIDE.data", self.profile.username)
                except KeyringError as exc:
                    raise BusinessError(
                        "CREDENTIALS_UNAVAILABLE",
                        "无法读取系统凭证库，请重新输入密码。",
                    ) from exc
                if password:
                    return self.profile.username, password
        raise BusinessError("UPSTREAM_AUTH_REQUIRED", "请先填写快期账户和密码。")

    def clear_session(self) -> None:
        self._password = None
