import { requestJson } from "../../../shared/api/http";
import { isRecord } from "../../../shared/lib/configValidation";
import type { DataPacket } from "../../../shared/lib/readResource";
import { validDate } from "../model/futuresResearch";
import type { FuturesDataset, FuturesQuery } from "./futures";
import { parseQuoteUnit } from "./wire";
import { queryLiveTerm } from "./localLiveTerm";

type TermQuery = Extract<FuturesQuery, { kind: "term" }>;

export function parseTerm(
  value: unknown,
  query: TermQuery,
): DataPacket<FuturesDataset> {
  if (
    !isRecord(value) ||
    value.source !== "TqSdk" ||
    value.universe !== "current-catalog" ||
    value.product !== query.product ||
    value.basis !== "settlement" ||
    query.basis !== "settlement" ||
    value.day !== query.at ||
    !validDate(query.at) ||
    !Array.isArray(value.rows) ||
    value.rows.length > 24 ||
    typeof value.catalog_version !== "string" ||
    typeof value.received_at !== "string" ||
    !Number.isFinite(Date.parse(value.received_at))
  )
    throw new Error("期限结构响应无效。");
  const unit = parseQuoteUnit(value.quote_unit);
  if (!unit) throw new Error("期限结构报价单位缺失。");
  const symbols = new Set<string>();
  const rows = value.rows.map((row) => {
    if (
      !isRecord(row) ||
      typeof row.symbol !== "string" ||
      !row.symbol ||
      symbols.has(row.symbol) ||
      (row.expiry !== null &&
        (typeof row.expiry !== "string" || !validDate(row.expiry))) ||
      (row.price !== null &&
        (typeof row.price !== "number" || !Number.isFinite(row.price))) ||
      (row.day !== null && row.day !== query.at) ||
      (row.price !== null && row.day === null)
    )
      throw new Error("期限结构月份或价格无效。");
    symbols.add(row.symbol);
    return {
      symbol: row.symbol,
      code: row.symbol.split(".").at(-1) || row.symbol,
      expiry: row.expiry ?? "",
      unit: unit.label,
      price: row.price,
      at: row.day,
    };
  });
  const covered = rows.some((row) => row.at !== null);
  const expiries = rows
    .map((row) => row.expiry)
    .filter(Boolean)
    .sort();
  return {
    data: {
      kind: "term",
      source: "TqSdk · 当前挂牌合约",
      retrievedAt: value.received_at,
      unit: unit.label,
      coverage: {
        start: expiries[0] || "",
        end: expiries.at(-1) || "",
      },
      availability: covered ? "available" : "no-coverage",
      rows,
    },
    updatedAt: null,
    partial: rows.some((row) => row.price === null || !row.expiry),
  };
}

export async function queryTerm(
  query: TermQuery,
  signal: AbortSignal,
): Promise<DataPacket<FuturesDataset>> {
  if (query.basis === "last") return queryLiveTerm(query, signal);
  return parseTerm(
    await requestJson("/api/v1/research/term-structure", {
      method: "POST",
      body: JSON.stringify({
        product: query.product,
        basis: query.basis,
        day: query.at,
      }),
      signal,
    }),
    query,
  );
}
