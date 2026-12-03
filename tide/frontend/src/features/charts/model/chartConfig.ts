import { isRecord } from "../../../shared/lib/configValidation";
import { defaultChartSettings, validateIndicatorParams } from "./indicators.js";
import { periods } from "./periods.js";
import {
  defaultLayout,
  parseAnnotations,
  parseLayout,
  type ChartAnnotation,
  type ChartLayout,
} from "./chartTools";

export interface ChartConfig {
  period: string;
  settings: typeof defaultChartSettings;
  annotations: ChartAnnotation[];
  layout: ChartLayout;
}
export const defaultChartConfig: ChartConfig = {
  period: "日K",
  settings: defaultChartSettings,
  annotations: [],
  layout: defaultLayout(),
};
export function parseChartConfig(value: unknown): ChartConfig {
  if (
    !isRecord(value) ||
    typeof value.period !== "string" ||
    !periods.includes(value.period) ||
    !isRecord(value.settings) ||
    !isRecord(value.settings.enabled) ||
    !isRecord(value.settings.params)
  )
    throw new Error("图表配置格式不正确。");
  const { enabled, params } = value.settings;
  for (const key of Object.keys(defaultChartSettings.enabled))
    if (typeof enabled[key] !== "boolean")
      throw new Error("指标开关格式不正确。");
  const parameters: Record<string, number> = {};
  for (const key of Object.keys(defaultChartSettings.params)) {
    const parameter = params[key];
    if (typeof parameter !== "number" || !Number.isFinite(parameter))
      throw new Error("指标参数必须是有效数字。");
    parameters[key] = parameter;
  }
  if (Object.keys(validateIndicatorParams(parameters)).length)
    throw new Error("指标参数超出范围或快慢周期不正确。");
  return {
    annotations: parseAnnotations(value.annotations),
    layout: parseLayout(value.layout),
    period: value.period,
    settings: {
      enabled: {
        ma: enabled.ma === true,
        boll: enabled.boll === true,
        volume: enabled.volume === true,
        openInterest: enabled.openInterest === true,
        macd: enabled.macd === true,
        rsi: enabled.rsi === true,
      },
      params: parameters,
    },
  };
}
