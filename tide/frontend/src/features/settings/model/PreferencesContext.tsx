import {
  createContext,
  useContext,
  useState,
  useEffect,
  useEffectEvent,
  useRef,
  type PropsWithChildren,
  type SetStateAction,
} from "react";
import { useConfigSection } from "../../../shared/lib/LocalConfig";
import { defaultDisplayConfig, parseDisplayConfig } from "./displayConfig";
import type { Theme } from "../../../shared/ui/ThemeContext";
import type { WorkspaceLayout } from "../../../shared/ui/workspaceLayout";
import type {
  ProviderConfig,
  ModelSettings,
  ModelSettingsAdapter,
} from "./types";
import { saveMcp, type McpService } from "./mcp";
function usePreferencesController(modelAdapter?: ModelSettingsAdapter) {
  const [connectionRevisions, setConnectionRevisions] = useState<
    Record<string, number>
  >({});
  const revise = (id: string) =>
    setConnectionRevisions((current) => ({
      ...current,
      [id]: (current[id] || 0) + 1,
    }));
  const [configs, setConfigs] = useState<Record<string, ProviderConfig>>({});
  const [defaultProvider, setDefault] = useState<string | null>(null);
  const [modelsError, setModelsError] = useState("");
  const [modelsLoading, setModelsLoading] = useState(!!modelAdapter);
  const modelRead = useRef<AbortController | null>(null);
  const applyModels = (value: ModelSettings) => {
    modelRead.current?.abort();
    modelRead.current = null;
    setModelsLoading(false);
    setConfigs(value.configs);
    setDefault(value.defaultProvider);
    setConnectionRevisions((current) => ({
      ...current,
      ...Object.fromEntries(
        Object.entries(value.configs).map(([id, config]) => [
          `model:${id}`,
          config.revision || 0,
        ]),
      ),
    }));
    setModelsError("");
  };
  const readModels = () => {
    if (!modelAdapter) return Promise.resolve();
    modelRead.current?.abort();
    const controller = new AbortController();
    modelRead.current = controller;
    return modelAdapter
      .load(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) applyModels(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setModelsError(
            error instanceof Error ? error.message : "无法读取模型配置。",
          );
      })
      .finally(() => {
        if (modelRead.current === controller) {
          modelRead.current = null;
          setModelsLoading(false);
        }
      });
  };
  const refreshModels = () => {
    if (modelAdapter) setModelsLoading(true);
    return readModels();
  };
  const loadModels = useEffectEvent(() => void readModels());
  useEffect(() => {
    loadModels();
    const refresh = () => {
      if (document.visibilityState === "visible" && !modelRead.current)
        loadModels();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      modelRead.current?.abort();
      modelRead.current = null;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [modelAdapter]);
  const setDefaultProvider = async (id: string | null) => {
    if (modelAdapter && id) applyModels(await modelAdapter.setDefault(id));
    else setDefault(id);
  };
  const [display, updateDisplay] = useConfigSection(
    "display",
    parseDisplayConfig,
  );
  const { showAgent, compact, theme } = display;
  const setWorkspaceLayout = (patch: Partial<WorkspaceLayout>) =>
    updateDisplay((current) => ({
      ...current,
      layout: { ...current.layout, ...patch },
    }));
  const setTheme = (theme: Theme) =>
    updateDisplay((current) => ({ ...current, theme }));
  const setShowAgent = (value: SetStateAction<boolean>) =>
    updateDisplay((current) => ({
      ...current,
      showAgent: typeof value === "function" ? value(current.showAgent) : value,
    }));
  const setCompact = (value: SetStateAction<boolean>) =>
    updateDisplay((current) => ({
      ...current,
      compact: typeof value === "function" ? value(current.compact) : value,
    }));
  const [mcpServices, setMcpServices] = useState<McpService[]>([]);
  const saveMcpService = (service: McpService) => {
    revise(`mcp:${service.id}`);
    setMcpServices((current) => saveMcp(current, service));
  };
  const removeMcpService = (id: string) =>
    setMcpServices((current) => current.filter((item) => item.id !== id));
  const toggleMcpService = (id: string) => {
    revise(`mcp:${id}`);
    setMcpServices((current) =>
      current.map((item) =>
        item.id === id ? { ...item, enabled: !item.enabled } : item,
      ),
    );
  };
  const saveConfig = async (id: string, config: ProviderConfig) => {
    if (modelAdapter) {
      const settings = await modelAdapter.save(id, config);
      applyModels(settings);
      return settings.configs[id];
    }
    revise(`model:${id}`);
    setConfigs((current) => ({ ...current, [id]: { ...config } }));
    if (defaultProvider === id && !config.enabled) setDefaultProvider(null);
    return config;
  };
  const resetDisplay = () => {
    updateDisplay(() => defaultDisplayConfig);
  };
  return {
    connectionRevisions,
    modelsError,
    modelsLoading,
    refreshModels,
    modelsPersistent: !!modelAdapter,
    configs,
    defaultProvider,
    setDefaultProvider,
    saveConfig,
    showAgent,
    setShowAgent,
    compact,
    setCompact,
    theme,
    setTheme,
    workspaceLayout: display.layout,
    setWorkspaceLayout,
    resetDisplay,
    mcpServices,
    saveMcpService,
    removeMcpService,
    toggleMcpService,
  };
}
const PreferencesContext = createContext<ReturnType<
  typeof usePreferencesController
> | null>(null);
export function PreferencesProvider({
  children,
  modelAdapter,
}: PropsWithChildren<{ modelAdapter?: ModelSettingsAdapter }>) {
  const value = usePreferencesController(modelAdapter);
  return <PreferencesContext value={value}>{children}</PreferencesContext>;
}
export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("PreferencesProvider is required");
  return value;
}
