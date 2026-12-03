import {
  useConfigSection,
  useLocalConfig,
} from "../../../shared/lib/LocalConfig";
import type { MarketFilters } from "./filters";
import { parseMarketConfig } from "./workspaceConfig";

export { filterPresetsKey } from "./filterPresets";
export type { FilterPreset } from "./filterPresets";

export function useFilterPresets() {
  const [config, update] = useConfigSection("market", parseMarketConfig);
  const storage = useLocalConfig();
  const save = (name: string, filters: MarketFilters, id?: string) =>
    update((current) => {
      if (id && !current.filterPresets.some((item) => item.id === id))
        throw new Error("常用筛选已不存在，请重新选择。");
      const preset = {
        id: id || crypto.randomUUID(),
        name: name.trim(),
        filters: { ...filters, smart: { ...filters.smart } },
      };
      return {
        ...current,
        filterPresets: id
          ? current.filterPresets.map((item) =>
              item.id === id ? preset : item,
            )
          : [...current.filterPresets, preset],
      };
    });
  const remove = (id: string) =>
    update((current) => ({
      ...current,
      filterPresets: current.filterPresets.filter((item) => item.id !== id),
    }));
  return {
    items: config.filterPresets,
    error: storage.error,
    pending: storage.pending,
    blocked: storage.blocked,
    save,
    remove,
  };
}
