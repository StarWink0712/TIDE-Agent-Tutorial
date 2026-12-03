import { ApiError, requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { ReadFailure, type DataPacket } from "../../../shared/lib/readResource";
import { validDate } from "../model/futuresResearch";
import { queryCalendar } from "./localCalendar";
import { querySpread } from "./localSpread";
import { queryTerm } from "./localTerm";
import type {
  FuturesDataSource,
  FuturesDataset,
  FuturesQuery,
  FuturesMetadata,
} from "./futures";

type DailyQuery = Extract<FuturesQuery, { kind: "settlement" | "ranking" }>;

function number(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("研究数值无效。");
  return value;
}
function date(value: unknown): string {
  if (value === null) return "";
  if (typeof value !== "string" || !validDate(value))
    throw new Error("研究日期无效。");
  return value;
}

export function parseDailyResearch(
  value: unknown,
  query: DailyQuery,
): DataPacket<FuturesDataset> {
  if (
    !isRecord(value) ||
    value.kind !== query.kind ||
    value.symbol !== query.symbol ||
    value.source !== "TqSdk" ||
    !Array.isArray(value.rows) ||
    (value.unit !== null && typeof value.unit !== "string") ||
    (value.availability !== "available" &&
      value.availability !== "no-coverage") ||
    typeof value.received_at !== "string" ||
    !Number.isFinite(Date.parse(value.received_at))
  )
    throw new Error("研究数据响应无效。");
  const metadata: FuturesMetadata = {
    source: value.source,
    retrievedAt: value.received_at,
    unit: value.unit ?? "",
    coverage: {
      start: date(value.coverage_start),
      end: date(value.coverage_end),
    },
    availability: value.availability,
  };
  if (query.kind === "settlement") {
    let previous = "";
    const rows = value.rows.map((row) => {
      if (!isRecord(row)) throw new Error("结算价记录无效。");
      const day = date(row.day);
      if (!day || day < query.start || day > query.end || day <= previous)
        throw new Error("结算价日期与查询不匹配。");
      previous = day;
      return { day, price: number(row.price) };
    });
    return {
      data: { ...metadata, kind: "settlement", rows },
      updatedAt: null,
      partial: rows.some(({ price }) => price === null),
    };
  }
  if (
    value.day !== query.day ||
    value.metric !== query.metric ||
    typeof value.scope !== "string"
  )
    throw new Error("会员排名口径不匹配。");
  const rows = value.rows.map((row) => {
    if (!isRecord(row) || typeof row.member !== "string" || !row.member)
      throw new Error("会员排名记录无效。");
    const rank = number(row.rank),
      quantity = number(row.quantity);
    if (
      rank === null ||
      rank < 1 ||
      !Number.isInteger(rank) ||
      quantity === null ||
      quantity < 0
    )
      throw new Error("会员排名数值无效。");
    return { rank, member: row.member, quantity, change: number(row.change) };
  });
  return {
    data: { ...metadata, kind: "ranking", rows, scope: value.scope },
    updatedAt: null,
  };
}

export const localFuturesData: FuturesDataSource = {
  supportedTermBases: ["settlement", "last"],
  liveTermSnapshots: true,
  get queryDate() {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
    }).format(new Date());
  },
  tradingDay: "",
  snapshotAt: "",
  async query(query, signal) {
    try {
      if (query.kind === "calendar")
        return await queryCalendar(query.month, signal);
      if (query.kind === "spread") return await querySpread(query, signal);
      if (query.kind === "term") return await queryTerm(query, signal);
      return parseDailyResearch(
        await requestJson("/api/v1/research/query", {
          method: "POST",
          body: JSON.stringify(query),
          signal,
        }),
        query,
      );
    } catch (error) {
      if (signal.aborted) throw error;
      if (error instanceof ApiError)
        throw new ReadFailure(
          error.code === "QUOTE_UNIT_UNKNOWN"
            ? "QUOTE_UNIT_UNKNOWN"
            : error.code === "CALENDAR_OUT_OF_RANGE"
              ? "OUT_OF_RANGE"
              : error.status === 401
                ? "AUTH_REQUIRED"
                : error.status === 403
                  ? "FORBIDDEN"
                  : error.status === 504
                    ? "TIMEOUT"
                    : "UNAVAILABLE",
        );
      throw error;
    }
  },
};
