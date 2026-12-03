import pytest
from keyring.errors import KeyringError
from pydantic import SecretStr

from tide_agent.errors import AgentError
from tide_agent.providers import ModelProviders
from tide_agent.schemas import ProviderInput
from tide_agent.storage import AgentStore


@pytest.fixture
def vault(monkeypatch):
    class Vault:
        def __init__(self):
            self.values = {}

        def get_password(self, service, username):
            return self.values.get((service, username))

        def set_password(self, service, username, password):
            self.values[service, username] = password

        def delete_password(self, service, username):
            del self.values[service, username]

    backend = Vault()
    monkeypatch.setattr(ModelProviders, "system_keyring", staticmethod(lambda: backend))
    return backend


def configuration(**changes):
    return ProviderInput.model_validate(
        {
            "name": "DeepSeek",
            "expected_revision": 0,
            "api_key": "test-only-key",
            "config": {
                "protocol": "openai",
                "endpoint": "https://example.com/v1",
                "model_id": "test",
                "max_input_tokens": 32000,
            },
            **changes,
        }
    )


async def test_keys_persist_by_default_and_restore_without_returning_secrets(
    tmp_path, vault
):
    database = tmp_path / "agent.db"
    async with AgentStore.open(database) as store:
        providers = ModelProviders(store)
        result = await providers.save("deepseek", configuration())
        saved = result.providers[0]
        assert saved.credential_storage == "keyring"
        assert vault.values[("TIDE.agent", saved.credential_id)] == "test-only-key"
        assert "test-only-key" not in result.model_dump_json()
        async with store.connection.execute("SELECT body FROM tide_models") as cursor:
            assert "test-only-key" not in (await cursor.fetchone())[0]

    async with AgentStore.open(database) as store:
        providers = ModelProviders(store)
        assert providers.keys == {}
        saved = await providers.get("deepseek")
        assert providers.read_key(saved) == SecretStr("test-only-key")
        assert (await providers.list()).providers[0].has_key
        await providers.save(
            "deepseek", configuration(expected_revision=1, api_key=None)
        )
        await providers.save(
            "deepseek",
            configuration(expected_revision=2, api_key="replacement-test-key"),
        )

    async with AgentStore.open(database) as store:
        providers = ModelProviders(store)
        saved = await providers.get("deepseek")
        assert providers.read_key(saved) == SecretStr("replacement-test-key")


async def test_explicit_session_choice_removes_saved_key(tmp_path, vault):
    database = tmp_path / "agent.db"
    async with AgentStore.open(database) as store:
        providers = ModelProviders(store)
        await providers.save("deepseek", configuration())
        result = await providers.save(
            "deepseek",
            configuration(expected_revision=1, api_key=None, remember_key=False),
        )
        assert result.providers[0].credential_storage == "session"
        assert not vault.values
        assert providers.read_key(result.providers[0]) == SecretStr("test-only-key")

    async with AgentStore.open(database) as store:
        providers = ModelProviders(store)
        assert not (await providers.list()).providers[0].has_key
        with pytest.raises(AgentError, match="API Key"):
            providers.read_key(await providers.get("deepseek"))


async def test_keyring_failure_does_not_claim_to_save(tmp_path, vault, monkeypatch):
    def fail(*args):
        raise KeyringError("locked")

    monkeypatch.setattr(vault, "set_password", fail)
    async with AgentStore.open(tmp_path / "agent.db") as store:
        providers = ModelProviders(store)
        with pytest.raises(AgentError, match="无法更新系统凭证库"):
            await providers.save("deepseek", configuration())
        assert providers.keys == {}
        assert (await providers.list()).providers == []
