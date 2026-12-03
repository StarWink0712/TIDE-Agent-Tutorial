import type { ProviderDefinition, ProviderConfig } from "./types";
export const providers: ProviderDefinition[] = [
  {
    id: "openai",
    name: "OpenAI",
    mark: "O",
    color: "#416b59",
    protocol: "OpenAI 兼容",
    endpoint: "https://api.openai.com/v1",
    models: ["gpt-4.1", "gpt-4.1-mini"],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    mark: "A",
    color: "#b47857",
    protocol: "Anthropic Messages",
    endpoint: "https://api.anthropic.com",
    models: ["claude-sonnet-4-5", "claude-opus-4-1"],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    mark: "G",
    color: "#557dad",
    protocol: "Gemini 原生",
    endpoint: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-2.5-pro", "gemini-2.5-flash"],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    mark: "D",
    color: "#567cb2",
    protocol: "OpenAI 兼容",
    endpoint: "https://api.deepseek.com",
    models: ["deepseek-v4-pro", "deepseek-flash"],
  },
  {
    id: "qwen",
    name: "阿里云百炼",
    mark: "Q",
    color: "#a68046",
    protocol: "OpenAI 兼容",
    endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-plus", "qwen-max"],
  },
  {
    id: "moonshot",
    name: "Moonshot / Kimi",
    mark: "K",
    color: "#546068",
    protocol: "OpenAI 兼容",
    endpoint: "https://api.moonshot.cn/v1",
    models: ["moonshot-v1-8k", "moonshot-v1-32k"],
  },
  {
    id: "zhipu",
    name: "智谱 GLM",
    mark: "Z",
    color: "#67758e",
    protocol: "OpenAI 兼容",
    endpoint: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-4-plus", "glm-4-flash"],
  },
  {
    id: "custom",
    name: "自定义服务",
    mark: "+",
    color: "#819169",
    protocol: "OpenAI 兼容",
    endpoint: "",
    models: [],
  },
];

export function createProviderDraft(
  provider: ProviderDefinition,
): ProviderConfig {
  return {
    endpoint: provider.endpoint,
    apiKey: "",
    modelId: provider.models[0] || "",
    protocol: provider.protocol,
    enabled: true,
    rememberKey: true,
  };
}

export function validateProviderConfig(config: ProviderConfig) {
  const errors: Partial<Record<keyof ProviderConfig, string>> = {};
  try {
    const url = new URL(config.endpoint);
    if (!["http:", "https:"].includes(url.protocol)) {
      errors.endpoint = "请填写以 http:// 或 https:// 开头的 API 地址";
    }
  } catch {
    errors.endpoint = "请填写完整的 API 地址";
  }
  if (!config.apiKey.trim() && !config.hasKey) errors.apiKey = "请填写 API Key";
  if (!config.modelId.trim()) errors.modelId = "请选择或输入模型 ID";
  return errors;
}
