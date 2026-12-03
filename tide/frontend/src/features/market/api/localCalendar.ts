import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import type { DataPacket } from "../../../shared/lib/readResource";
import { validDate } from "../model/futuresResearch";
import type { FuturesDataset } from "./futures";

export function parseCalendar(
  value: unknown,
  month: string,
): DataPacket<FuturesDataset> {
  if (
    !isRecord(value) ||
    value.month !== month ||
    value.source !== "Shinny calendar" ||
    !Array.isArray(value.days) ||
    typeof value.fetched_at !== "string" ||
    !Number.isFinite(Date.parse(value.fetched_at)) ||
    typeof value.stale !== "boolean" ||
    typeof value.coverage_start !== "string" ||
    !validDate(value.coverage_start) ||
    typeof value.coverage_end !== "string" ||
    !validDate(value.coverage_end)
  )
    throw new Error("交易日历响应无效。");
  const [year, number] = month.split("-").map(Number);
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  if (value.days.length !== length) throw new Error("交易日历日期不完整。");
  const days = value.days.map((item, index) => {
    const day = `${month}-${String(index + 1).padStart(2, "0")}`;
    if (
      !isRecord(item) ||
      item.day !== day ||
      typeof item.trading !== "boolean"
    )
      throw new Error("交易日历日期无效。");
    return {
      day,
      trading: item.trading,
      note: item.trading ? "交易日" : "休市",
      sessions: [],
      sessionsKnown: false,
    };
  });
  return {
    data: {
      kind: "calendar",
      source: "快期交易日历",
      unit: "",
      coverage: { start: value.coverage_start, end: value.coverage_end },
      retrievedAt: value.fetched_at,
      availability: "available",
      days,
    },
    updatedAt: null,
    freshness: value.stale ? "stale" : "fresh",
  };
}

export async function queryCalendar(
  month: string,
  signal: AbortSignal,
): Promise<DataPacket<FuturesDataset>> {
  return parseCalendar(
    await requestJson(
      `/api/v1/instruments/calendar?${new URLSearchParams({ month })}`,
      { signal },
    ),
    month,
  );
}
