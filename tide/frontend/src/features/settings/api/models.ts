import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import type {
  ModelSettings,
  ModelSettingsAdapter,
  ProviderConfig,
} from "../model/types";
import { providers } from "../model/providers";

const protocols: Record<string, string> = {
  "OpenAI 兼容": "openai",
  "Anthropic Messages": "anthropic",
  "Gemini 原生": "gemini",
};
export function parseModelSettings(value: unknown): ModelSettings {
  if (
    !isRecord(value) ||
    !Array.isArray(value.providers) ||
    !(
      value.default_provider === null ||
      typeof value.default_provider === "string"
    )
  )
    throw new Error("模型配置响应无效。");
  const configs: Record<string, ProviderConfig> = {};
  for (const item of value.providers) {
    if (
      !isRecord(item) ||
      !isRecord(item.config) ||
      typeof item.id !== "string" ||
      typeof item.enabled !== "boolean" ||
      typeof item.has_key !== "boolean" ||
      typeof item.revision !== "number" ||
      typeof item.config.endpoint !== "string" ||
      typeof item.config.model_id !== "string"
    )
      throw new Error("模型配置响应无效。");
    const protocolId = item.config.protocol;
    const protocol = Object.keys(protocols).find((key) => protocols[key] === protocolId);
    const storage = item.credential_storage;
    if (!protocol || !["session", "keyring", "none"].includes(String(storage)))
      throw new Error("模型协议或凭证状态无效。");
    configs[item.id] = {
      apiKey: "",
      endpoint: item.config.endpoint,
      modelId: item.config.model_id,
      protocol,
      enabled: item.enabled,
      revision: item.revision,
      hasKey: item.has_key,
      rememberKey: storage === "keyring" || !item.has_key,
      credentialStorage:
        storage === "keyring"
          ? "keyring"
          : storage === "session"
            ? "session"
            : "none",
      maxInputTokens:
        typeof item.config.max_input_tokens === "number"
          ? item.config.max_input_tokens
          : undefined,
    };
  }
  return { configs, defaultProvider: value.default_provider };
}
export const localModels: ModelSettingsAdapter = {
  async load(signal) {
    return parseModelSettings(
      await requestJson("/api/v1/agent/models", { signal }),
    );
  },
  async save(id, config) {
    return parseModelSettings(
      await requestJson(`/api/v1/agent/models/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify({
          name: providers.find((item) => item.id === id)?.name || id,
          config: {
            protocol: protocols[config.protocol],
            endpoint: config.endpoint,
            model_id: config.modelId,
            max_input_tokens: config.maxInputTokens || null,
          },
          expected_revision: config.revision || 0,
          enabled: config.enabled,
          api_key: config.apiKey.trim() || null,
          remember_key: config.rememberKey ?? true,
        }),
      }),
    );
  },
  async setDefault(id) {
    return parseModelSettings(
      await requestJson(
        `/api/v1/agent/models/${encodeURIComponent(id)}/default`,
        { method: "POST" },
      ),
    );
  },
};
