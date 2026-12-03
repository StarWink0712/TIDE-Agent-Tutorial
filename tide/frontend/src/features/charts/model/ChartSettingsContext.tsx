import {
  createContext,
  useContext,
  useState,
  type PropsWithChildren,
  type SetStateAction,
} from "react";
import { defaultChartSettings } from "./indicators.js";
import type { ChartEvidence } from "./types";
import { useConfigSection } from "../../../shared/lib/LocalConfig";
import { defaultChartConfig, parseChartConfig } from "./chartConfig";
import type { ChartAnnotation } from "./chartTools";
function useChartController() {
  const [config, updateConfig] = useConfigSection("chart", parseChartConfig);
  const { period, settings } = config;
  const [undo, setUndo] = useState<{
    symbol: string;
    period: string;
    before: ChartAnnotation[];
    after: ChartAnnotation[];
  } | null>(null);
  const changeAnnotations = async (
    symbol: string,
    period: string,
    transform: (items: ChartAnnotation[]) => ChartAnnotation[],
  ) => {
    let before: ChartAnnotation[] = [],
      after: ChartAnnotation[] = [];
    const saved = await updateConfig((current) => {
      before = current.annotations.filter(
        (item) => item.symbol === symbol && item.period === period,
      );
      after = transform(before);
      return {
        ...current,
        annotations: [
          ...current.annotations.filter(
            (item) => item.symbol !== symbol || item.period !== period,
          ),
          ...after,
        ],
      };
    });
    if (saved) setUndo({ symbol, period, before, after });
    return saved;
  };
  const canUndo = (symbol: string, period: string) =>
    !!undo &&
    undo.symbol === symbol &&
    undo.period === period &&
    JSON.stringify(
      config.annotations.filter(
        (item) => item.symbol === symbol && item.period === period,
      ),
    ) === JSON.stringify(undo.after);
  const undoAnnotations = async (symbol: string, period: string) => {
    if (!undo || !canUndo(symbol, period)) return;
    if (
      await updateConfig((current) => {
        const latest = current.annotations.filter(
          (item) => item.symbol === symbol && item.period === period,
        );
        if (JSON.stringify(latest) !== JSON.stringify(undo.after))
          throw new Error("标注已更新，无法撤销旧版本。");
        return {
          ...current,
          annotations: [
            ...current.annotations.filter(
              (item) => item.symbol !== symbol || item.period !== period,
            ),
            ...undo.before,
          ],
        };
      })
    )
      setUndo(null);
  };
  const setPeriod = (value: SetStateAction<string>) =>
    updateConfig((current) => ({
      ...current,
      period: typeof value === "function" ? value(current.period) : value,
    }));
  const setSettings = (value: SetStateAction<typeof defaultChartSettings>) =>
    updateConfig((current) => ({
      ...current,
      settings: typeof value === "function" ? value(current.settings) : value,
    }));
  const [evidence, setEvidence] = useState<ChartEvidence | null>(null);
  const reset = async () => {
    if (await updateConfig(() => defaultChartConfig)) setEvidence(null);
  };
  return {
    config,
    updateConfig,
    annotations: config.annotations,
    changeAnnotations,
    canUndo,
    undoAnnotations,
    period,
    setPeriod,
    settings,
    setSettings,
    evidence,
    setEvidence,
    reset,
  };
}
const ChartSettingsContext = createContext<ReturnType<
  typeof useChartController
> | null>(null);
export function ChartSettingsProvider({ children }: PropsWithChildren) {
  const value = useChartController();
  return <ChartSettingsContext value={value}>{children}</ChartSettingsContext>;
}
export function useChartSettings() {
  const value = useContext(ChartSettingsContext);
  if (!value) throw new Error("ChartSettingsProvider is required");
  return value;
}
