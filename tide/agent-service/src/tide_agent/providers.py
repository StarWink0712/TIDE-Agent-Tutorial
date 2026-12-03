"""Model settings and explicit session/system credential storage."""

# 学习入口：第 01、02 章。模型配置和密钥分开存：SQLite 保存端点、模型名、版本等，
# 密钥按用户选择留在内存或系统钥匙串。任务记录只引用配置，不携带明文 Key。
# 保存配置后由 engine/models.py 创建客户端；创建客户端本身还没有发出模型请求。

import asyncio
from uuid import uuid4

import httpx
import keyring
from keyring.errors import KeyringError
from pydantic import SecretStr

from tide_agent.errors import AgentError
from tide_agent.schemas import Provider, ProviderInput, ProviderSettings
from tide_agent.storage import AgentStore


class ModelProviders:
    def __init__(self, store: AgentStore) -> None:
        self.store = store
        self.keys: dict[str, SecretStr] = {}
        self.lock = asyncio.Lock()

    async def get(self, id: str) -> Provider:
        item = next(
            (item for item in await self.store.providers() if item.id == id), None
        )
        if item is None:
            raise AgentError("NOT_FOUND", "模型服务不存在。", 404)
        return item

    def read_key(self, provider: Provider) -> SecretStr:
        if provider.id in self.keys:
            return self.keys[provider.id]
        if provider.credential_storage == "keyring":
            try:
                value = self.system_keyring().get_password(
                    "TIDE.agent", provider.credential_id
                )
            except KeyringError:
                raise AgentError(
                    "AUTH_REQUIRED", "无法读取系统凭证，请重新输入 API Key。"
                ) from None
            if value:
                return SecretStr(value)
        raise AgentError("AUTH_REQUIRED", "请配置模型 API Key。", 409)

    @staticmethod
    def system_keyring() -> keyring.backend.KeyringBackend:
        backend = keyring.get_keyring()
        if type(backend).__module__ not in {
            "keyring.backends.macOS",
            "keyring.backends.Windows",
            "keyring.backends.SecretService",
            "keyring.backends.kwallet",
        }:
            raise AgentError(
                "CREDENTIALS_UNAVAILABLE", "系统凭证库不可用，请选择仅本次会话。", 409
            )
        return backend

    async def list(self) -> ProviderSettings:
        providers = await self.store.providers()
        for item in providers:
            item.has_key = item.id in self.keys or item.credential_storage == "keyring"
        return ProviderSettings(
            providers=providers, default_provider=await self.store.default_provider()
        )

    async def save(self, id: str, body: ProviderInput) -> ProviderSettings:
        # expected_revision 防止旧设置页覆盖新配置。Key 未重新填写时读取已有凭证，
        # 系统钥匙串更新失败就报错，不能让页面误以为密钥已保存或已删除。
        async with self.lock:
            old = next((p for p in await self.store.providers() if p.id == id), None)
            if body.expected_revision != (old.revision if old else 0):
                raise AgentError("CONFLICT", "模型配置已更新，请重新读取。", 409)
            key = body.api_key
            if key is None and old is not None:
                key = self.read_key(old)
            if key is None or not key.get_secret_value().strip():
                raise AgentError("VALIDATION_ERROR", "请填写 API Key。", 422)
            try:
                credential_id = old.credential_id if old else str(uuid4())
                if body.remember_key:
                    self.system_keyring().set_password(
                        "TIDE.agent", credential_id, key.get_secret_value()
                    )
                elif old and old.credential_storage == "keyring":
                    self.system_keyring().delete_password("TIDE.agent", credential_id)
            except KeyringError:
                raise AgentError(
                    "CREDENTIALS_UNAVAILABLE", "无法更新系统凭证库。", 409
                ) from None
            provider = Provider(
                id=id,
                name=body.name,
                config=body.config,
                enabled=body.enabled,
                revision=body.expected_revision + 1,
                credential_storage="keyring" if body.remember_key else "session",
                has_key=True,
                credential_id=credential_id,
            )
            await self.store.save_provider(provider)
            self.keys[id] = key
            if not await self.store.default_provider() and provider.enabled:
                await self.store.set_default_provider(id)
            if not provider.enabled and await self.store.default_provider() == id:
                await self.store.set_default_provider(None)
        return await self.list()

    async def set_default(self, id: str) -> ProviderSettings:
        provider = await self.get(id)
        if not provider.enabled:
            raise AgentError("CONFLICT", "模型服务已停用。", 409)
        await self.store.set_default_provider(id)
        return await self.list()

    async def check(self, id: str) -> None:
        # 这里只请求厂商模型目录，验证连接和认证；不会生成回答，
        # 也不能据此证明某个模型的流式输出、工具调用都已兼容。
        provider = await self.get(id)
        if not provider.enabled:
            raise AgentError("FORBIDDEN", "模型服务已停用。", 409)
        key = self.read_key(provider).get_secret_value()
        endpoint = str(provider.config.endpoint).rstrip("/")
        if provider.config.protocol == "anthropic":
            url = f"{endpoint}/v1/models"
            headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
        elif provider.config.protocol == "gemini":
            if not endpoint.endswith(("/v1", "/v1beta")):
                endpoint += "/v1beta"
            url = f"{endpoint}/models"
            headers = {"x-goog-api-key": key}
        else:
            url = f"{endpoint}/models"
            headers = {"Authorization": f"Bearer {key}"}
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                response = await client.get(url, headers=headers)
        except httpx.TimeoutException:
            raise AgentError("TIMEOUT", "模型服务连接超时。", 504) from None
        except httpx.HTTPError:
            raise AgentError("DISCONNECTED", "无法连接模型服务。") from None
        if response.status_code in {401, 403}:
            raise AgentError("AUTH_REQUIRED", "模型认证失败，请检查 API Key。")
        if response.is_error:
            raise AgentError("UNAVAILABLE", "模型服务未能返回模型目录。")
