from pathlib import Path

import pytest
from keyring.backend import KeyringBackend
from keyring.errors import KeyringError

from tide_business.adapters.credentials import Credentials
from tide_business.errors import BusinessError


class MemoryKeyring(KeyringBackend):
    priority = 1

    def __init__(self):
        self.values = {}

    def get_password(self, service, username):
        return self.values.get((service, username))

    def set_password(self, service, username, password):
        self.values[service, username] = password

    def delete_password(self, service, username):
        self.values.pop((service, username), None)


def test_session_password_is_not_written_to_profile(tmp_path: Path):
    credentials = Credentials(tmp_path, MemoryKeyring())
    credentials.save("account", "test-private-password", False)
    assert credentials.storage == "session"
    assert credentials.read() == ("account", "test-private-password")
    assert "test-private-password" not in credentials.path.read_text()
    restarted = Credentials(tmp_path, MemoryKeyring())
    with pytest.raises(BusinessError, match="请先填写"):
        restarted.read()


def test_remembered_credentials_survive_restart_via_store(tmp_path: Path):
    backend = MemoryKeyring()
    credentials = Credentials(tmp_path, backend)
    credentials.save("account", "test-private-password", True)
    restarted = Credentials(tmp_path, backend)
    assert restarted.read() == ("account", "test-private-password")
    assert "test-private-password" not in restarted.path.read_text()
    restarted.save("account", "session-password", False)
    assert not backend.values


def test_failed_removal_keeps_profile_instead_of_claiming_session_only(
    tmp_path, monkeypatch
):
    backend = MemoryKeyring()
    credentials = Credentials(tmp_path, backend)
    credentials.save("account", "previous-password", True)
    previous_profile = credentials.path.read_text()

    def fail(*args):
        raise KeyringError("private system details")

    monkeypatch.setattr(backend, "delete_password", fail)
    with pytest.raises(BusinessError) as failure:
        credentials.save("account", "new-password", False)
    assert failure.value.code == "CREDENTIALS_REMOVE_FAILED"
    assert "private system details" not in failure.value.message
    assert credentials.path.read_text() == previous_profile
    assert credentials.storage == "keyring"
    assert credentials.read() == ("account", "previous-password")


def test_failed_existing_key_update_is_an_error_but_new_unavailable_store_uses_session(
    tmp_path, monkeypatch
):
    backend = MemoryKeyring()
    credentials = Credentials(tmp_path, backend)
    credentials.save("account", "previous-password", True)

    def fail(*args):
        raise KeyringError("denied")

    monkeypatch.setattr(backend, "set_password", fail)
    with pytest.raises(BusinessError, match="无法更新"):
        credentials.save("account", "new-password", True)
    assert credentials.read() == ("account", "previous-password")
    fresh = Credentials(tmp_path / "fresh", backend)
    fresh.save("new-account", "session-password", True)
    assert fresh.storage == "session"
    assert "session-password" not in fresh.path.read_text()


def test_inaccessible_existing_key_is_not_silently_forgotten_and_absent_key_can_be_removed(
    tmp_path, monkeypatch
):
    backend = MemoryKeyring()
    credentials = Credentials(tmp_path, backend)
    credentials.save("account", "previous-password", True)
    monkeypatch.setattr(credentials, "_system_backend", lambda: None)
    with pytest.raises(BusinessError, match="已有的系统凭证"):
        credentials.save("account", "session-password", False)
    assert credentials.profile.remembered
    monkeypatch.setattr(credentials, "_system_backend", lambda: backend)
    backend.values.clear()
    credentials.save("account", "session-password", False)
    assert credentials.storage == "session" and not credentials.profile.remembered
