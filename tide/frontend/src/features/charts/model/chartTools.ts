import { isRecord } from "../../../shared/lib/configValidation";
import { periods } from "./periods.js";
import type { Candle } from "../../market/api/types";

export type ChartMode =
  "pan" | "select" | "horizontal" | "trend" | "text" | "edit";
export interface ChartAnchor {
  time: number;
  price: number;
}
export interface ChartAnnotation {
  id: string;
  symbol: string;
  period: string;
  type: "horizontal" | "trend" | "text";
  anchors: ChartAnchor[];
  text: string;
}
export interface ChartPane {
  id: string;
  symbol: string;
  period: string;
}
export interface ChartLayout {
  count: 1 | 2 | 4;
  panes: ChartPane[];
  activeId: string;
  linkSymbol: boolean;
  linkTime: boolean;
}
export interface ChartWindow {
  startTime: number;
  endTime: number;
}
export interface ViewportRequest extends ChartWindow {
  id: string;
  focusTime?: number;
}
export const defaultLayout = (): ChartLayout => ({
  count: 1,
  panes: [],
  activeId: "pane-1",
  linkSymbol: false,
  linkTime: false,
});
export function resolveLayout(
  layout: ChartLayout,
  symbol: string,
  period: string,
): ChartLayout {
  const panes = layout.panes.length
    ? layout.panes
    : Array.from({ length: 4 }, (_, index) => ({
        id: `pane-${index + 1}`,
        symbol,
        period,
      }));
  return {
    ...layout,
    panes: panes.map((pane) => ({
      ...pane,
      symbol:
        pane.id === layout.activeId || layout.linkSymbol ? symbol : pane.symbol,
      period: pane.id === layout.activeId ? period : pane.period,
    })),
  };
}
export function parseAnnotations(value: unknown): ChartAnnotation[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("图表标注格式不正确。");
  const annotations = value.map((item): ChartAnnotation => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      typeof item.symbol !== "string" ||
      !item.symbol ||
      typeof item.period !== "string" ||
      !periods.includes(item.period) ||
      (item.type !== "horizontal" &&
        item.type !== "trend" &&
        item.type !== "text") ||
      !Array.isArray(item.anchors) ||
      item.anchors.length !== (item.type === "trend" ? 2 : 1) ||
      typeof item.text !== "string" ||
      item.text.length > 120
    )
      throw new Error("图表标注字段不正确。");
    const anchors = item.anchors.map((anchor): ChartAnchor => {
      if (
        !isRecord(anchor) ||
        typeof anchor.time !== "number" ||
        !Number.isFinite(anchor.time) ||
        !Number.isFinite(new Date(anchor.time).getTime()) ||
        typeof anchor.price !== "number" ||
        !Number.isFinite(anchor.price)
      )
        throw new Error("标注坐标不正确。");
      return { time: anchor.time, price: anchor.price };
    });
    if (item.type === "text" && !item.text.trim())
      throw new Error("文字标注不能为空。");
    return {
      id: item.id,
      symbol: item.symbol,
      period: item.period,
      type: item.type,
      anchors,
      text: item.text,
    };
  });
  if (new Set(annotations.map((item) => item.id)).size !== annotations.length)
    throw new Error("标注 ID 重复。");
  return annotations;
}
export function parseLayout(value: unknown): ChartLayout {
  if (value === undefined) return defaultLayout();
  if (
    !isRecord(value) ||
    (value.count !== 1 && value.count !== 2 && value.count !== 4) ||
    typeof value.activeId !== "string" ||
    !["pane-1", "pane-2", "pane-3", "pane-4"].includes(value.activeId) ||
    typeof value.linkSymbol !== "boolean" ||
    typeof value.linkTime !== "boolean" ||
    !Array.isArray(value.panes) ||
    (value.panes.length !== 0 && value.panes.length !== 4)
  )
    throw new Error("图表布局格式不正确。");
  const panes = value.panes.map((pane, index): ChartPane => {
    if (
      !isRecord(pane) ||
      pane.id !== `pane-${index + 1}` ||
      typeof pane.symbol !== "string" ||
      typeof pane.period !== "string" ||
      !periods.includes(pane.period)
    )
      throw new Error("图表格子配置不正确。");
    return { id: pane.id, symbol: pane.symbol, period: pane.period };
  });
  if (
    (value.count === 1 && value.activeId !== "pane-1") ||
    (value.count > 1 &&
      (panes.length !== 4 ||
        !panes
          .slice(0, value.count)
          .some((pane) => pane.id === value.activeId)))
  )
    throw new Error("激活图表不在当前布局内。");
  return {
    count: value.count,
    panes,
    activeId: value.activeId,
    linkSymbol: value.linkSymbol,
    linkTime: value.linkTime,
  };
}
export function nearestSample(times: number[], target: number) {
  if (
    !times.length ||
    !Number.isFinite(target) ||
    target < times[0] ||
    target > times[times.length - 1]
  )
    return null;
  return times.reduce(
    (best, time, index) =>
      Math.abs(time - target) < Math.abs(times[best] - target) ? index : best,
    0,
  );
}
export function windowIndices(times: number[], range: ChartWindow) {
  const start = times.findIndex((time) => time >= range.startTime);
  let end = times.length - 1;
  while (end >= 0 && times[end] > range.endTime) end--;
  return start < 0 || end < start ? null : { start, end };
}
export function focusWindow(times: number[], index: number): ChartWindow {
  return {
    startTime: times[Math.max(0, index - 20)],
    endTime: times[Math.min(times.length - 1, index + 20)],
  };
}
export function mergeHistory(current: Candle[], earlier: Candle[]) {
  const first = current[0]?.time ?? Infinity;
  const merged = new Map(
    earlier
      .filter((candle) => candle.time < first)
      .map((candle) => [candle.time, candle]),
  );
  current.forEach((candle) => merged.set(candle.time, candle));
  return [...merged.values()].sort((a, b) => a.time - b.time);
}
export function shiftedAnchors(
  anchors: ChartAnchor[],
  from: ChartAnchor,
  to: ChartAnchor,
  times: number[],
  tick: number,
  decimals: number,
) {
  const delta = times.indexOf(to.time) - times.indexOf(from.time);
  const moved = anchors.map((anchor) => {
    const index = times.indexOf(anchor.time) + delta;
    return {
      time: times[index],
      price: Number(
        (
          Math.round((anchor.price + to.price - from.price) / tick) * tick
        ).toFixed(decimals),
      ),
    };
  });
  return moved.every((anchor) => anchor.time !== undefined) ? moved : anchors;
}
