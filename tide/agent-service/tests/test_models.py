import pytest
from langchain_anthropic import ChatAnthropic
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_openai import ChatOpenAI
from pydantic import SecretStr, ValidationError

from tide_agent.engine.models import ModelConfig, create_model


@pytest.mark.parametrize(
    ("protocol", "endpoint", "model_id", "model_class"),
    [
        ("openai", "http://127.0.0.1:19000/v1", "custom-model", ChatOpenAI),
        ("anthropic", "http://127.0.0.1:19000", "claude-test", ChatAnthropic),
        (
            "gemini",
            "http://127.0.0.1:19000/v1beta",
            "gemini-test",
            ChatGoogleGenerativeAI,
        ),
    ],
)
def test_clients_are_constructed_without_network_or_implicit_keys(
    protocol, endpoint, model_id, model_class, monkeypatch
):
    monkeypatch.setenv("OPENAI_API_KEY", "not-the-user-key")
    config = ModelConfig(
        protocol=protocol,
        endpoint=endpoint,
        model_id=model_id,
        max_input_tokens=32_000,
    )
    key = SecretStr("offline-test-key")
    binding = create_model(config, key)
    assert isinstance(binding.chat, model_class)
    assert binding.chat.profile["max_input_tokens"] == 32_000
    assert binding.chat.max_retries == 0
    assert "offline-test-key" not in str(config.model_dump())
    if protocol == "openai":
        assert binding.chat.openai_api_key == key
        assert binding.chat.openai_api_base == endpoint
        assert binding.chat.use_responses_api is False
    elif protocol == "anthropic":
        assert binding.chat.anthropic_api_key == key
        assert binding.chat.anthropic_api_url == endpoint
    else:
        assert binding.chat.google_api_key == key
        assert binding.chat.base_url == "http://127.0.0.1:19000"
        assert binding.chat.api_version == "v1beta"
        assert binding.chat.vertexai is False


def test_unknown_model_requires_context_capacity_and_nonempty_key():
    config = ModelConfig(
        protocol="openai",
        endpoint="http://127.0.0.1:19000/v1",
        model_id="unknown-model",
    )
    with pytest.raises(ValueError, match="max_input_tokens"):
        create_model(config, SecretStr("offline-test-key"))
    with pytest.raises(ValueError, match="API Key"):
        create_model(config, SecretStr(""))


def test_endpoint_cannot_store_credentials():
    with pytest.raises(ValidationError):
        ModelConfig(
            protocol="openai",
            endpoint="https://example.com/v1?api_key=secret",
            model_id="model",
        )
