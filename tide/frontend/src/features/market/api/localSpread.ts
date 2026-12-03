import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import type { DataPacket } from "../../../shared/lib/readResource";
import { barPeriod, parseBars } from "../../charts/api/bars";
import type { FuturesDataset, FuturesQuery } from "./futures";
import { parseQuoteUnit } from "./wire";

type SpreadQuery = Extract<FuturesQuery, { kind: "spread" }>;

export function parseSpread(
  value: unknown,
  query: SpreadQuery,
): DataPacket<FuturesDataset> {
  if (
    !isRecord(value) ||
    value.source !== "TqSdk" ||
    value.method !== "aligned-spread-v1" ||
    value.period !== barPeriod(query.period) ||
    !Array.isArray(value.points) ||
    value.points.length < 2 ||
    value.points.length > (query.count || 1000)
  )
    throw new Error("价差响应无效。");
  const unit = parseQuoteUnit(value.quote_unit);
  if (!unit) throw new Error("价差报价单位缺失。");
  const left = parseBars(value.a, query.a, query.period);
  const right = parseBars(value.b, query.b, query.period);
  if (
    !left ||
    !right ||
    left.data.length !== value.points.length ||
    right.data.length !== value.points.length
  )
    throw new Error("价差样本未对齐。");
  const points = value.points.map((point, index) => {
    if (
      !isRecord(point) ||
      typeof point.time !== "string" ||
      Date.parse(point.time) !== left.data[index].time ||
      left.data[index].time !== right.data[index].time ||
      typeof point.value !== "number" ||
      !Number.isFinite(point.value)
    )
      throw new Error("价差时间或数值无效。");
    return { time: left.data[index].time, value: point.value };
  });
  return {
    data: {
      kind: "spread",
      source: value.source,
      unit: unit.label,
      coverage: {
        start: new Date(left.data[0].time).toISOString(),
        end: new Date(left.data.at(-1)!.time).toISOString(),
      },
      availability: "available",
      a: left.data,
      b: right.data,
      points,
    },
    updatedAt: null,
    partial: left.partial || right.partial,
  };
}

export async function querySpread(
  query: SpreadQuery,
  signal: AbortSignal,
): Promise<DataPacket<FuturesDataset>> {
  return parseSpread(
    await requestJson("/api/v1/analytics/spreads", {
      method: "POST",
      body: JSON.stringify({
        a: query.a,
        b: query.b,
        period: barPeriod(query.period),
        count: query.count,
      }),
      signal,
    }),
    query,
  );
}
