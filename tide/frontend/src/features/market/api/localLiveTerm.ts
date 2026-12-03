import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import { ReadFailure, type DataPacket } from "../../../shared/lib/readResource";
import { validDate } from "../model/futuresResearch";
import type { FuturesDataset, FuturesQuery } from "./futures";
import { parseQuoteUnit } from "./wire";

type TermQuery = Extract<FuturesQuery, { kind: "term" }>;

function exclusionReason(state: unknown): string {
  switch (state) {
    case "ready":
      return "";
    case "waiting":
      return "等待报价";
    case "missing":
      return "未取得价格或时间";
    case "stale":
      return "报价已过期";
    case "future":
      return "报价时间异常";
    case "error":
      return "行情订阅失败";
    default:
      throw new Error("期限结构报价状态无效。");
  }
}

export function parseLiveTerm(
  value: unknown,
  query: TermQuery,
): DataPacket<FuturesDataset> {
  if (
    !isRecord(value) ||
    value.source !== "TqSdk" ||
    value.basis !== "last" ||
    query.basis !== "last" ||
    query.at !== "latest" ||
    value.product !== query.product ||
    value.universe !== "current-catalog" ||
    value.observation !== "local-latest-quotes" ||
    typeof value.captured_at !== "string" ||
    !Number.isFinite(Date.parse(value.captured_at)) ||
    value.max_quote_age_seconds !== 30 ||
    value.future_tolerance_seconds !== 5 ||
    typeof value.catalog_version !== "string" ||
    !Array.isArray(value.rows) ||
    value.rows.length > 24
  )
    throw new Error("最新价期限结构响应无效。");
  const unit = parseQuoteUnit(value.quote_unit);
  if (!unit) throw new Error("期限结构报价单位缺失。");
  const capturedAt = value.captured_at;
  const symbols = new Set<string>();
  const rows = value.rows.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.symbol !== "string" ||
      !row.symbol.startsWith(query.product) ||
      !/^\d+$/.test(row.symbol.slice(query.product.length)) ||
      symbols.has(row.symbol) ||
      (row.expiry !== null &&
        (typeof row.expiry !== "string" || !validDate(row.expiry))) ||
      (row.price !== null &&
        (typeof row.price !== "number" || !Number.isFinite(row.price))) ||
      (row.quote_at !== null &&
        (typeof row.quote_at !== "string" ||
          !Number.isFinite(Date.parse(row.quote_at)))) ||
      (row.error_code !== null && typeof row.error_code !== "string")
    )
      throw new Error("期限结构报价记录无效。");
    const reason = exclusionReason(row.state);
    if (
      row.state === "ready" &&
      (row.price === null ||
        row.quote_at === null ||
        row.error_code !== null ||
        Date.parse(capturedAt) - Date.parse(row.quote_at) > 30_000 ||
        Date.parse(capturedAt) - Date.parse(row.quote_at) < -5_000)
    )
      throw new Error("期限结构报价的新鲜度不匹配。");
    symbols.add(row.symbol);
    return {
      symbol: row.symbol,
      code: row.symbol.split(".").at(-1) || row.symbol,
      expiry: row.expiry ?? "",
      unit: unit.label,
      price: row.price,
      at: row.quote_at,
      observedAt: capturedAt,
      exclusionReason: reason,
    };
  });
  const expiries = rows
    .map((row) => row.expiry)
    .filter(Boolean)
    .sort();
  return {
    data: {
      kind: "term",
      source: "TqSdk · 本地行情快照",
      unit: unit.label,
      observedAt: capturedAt,
      retrievedAt: capturedAt,
      coverage: { start: expiries[0] || "", end: expiries.at(-1) || "" },
      availability: "available",
      rows,
    },
    updatedAt: null,
    partial: rows.some((row) => row.exclusionReason || !row.expiry),
  };
}

export async function queryLiveTerm(
  query: TermQuery,
  signal: AbortSignal,
): Promise<DataPacket<FuturesDataset>> {
  if (query.at !== "latest") throw new ReadFailure("NOT_SUPPORTED");
  return parseLiveTerm(
    await requestJson("/api/v1/research/term-structure", {
      method: "POST",
      body: JSON.stringify({ product: query.product, basis: "last" }),
      signal,
    }),
    query,
  );
}
