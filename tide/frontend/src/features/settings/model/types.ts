export interface ProviderDefinition {
  id: string;
  name: string;
  mark: string;
  color: string;
  protocol: string;
  endpoint: string;
  models: string[];
}
export interface ProviderConfig {
  endpoint: string;
  apiKey: string;
  modelId: string;
  protocol: string;
  enabled: boolean;
  hasKey?: boolean;
  rememberKey?: boolean;
  credentialStorage?: "session" | "keyring" | "none";
  maxInputTokens?: number;
  revision?: number;
}
export interface ModelSettings {
  configs: Record<string, ProviderConfig>;
  defaultProvider: string | null;
}
export interface ModelSettingsAdapter {
  load(signal: AbortSignal): Promise<ModelSettings>;
  save(id: string, config: ProviderConfig): Promise<ModelSettings>;
  setDefault(id: string): Promise<ModelSettings>;
}
