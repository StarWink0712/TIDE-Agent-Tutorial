import type { Candle } from "./types";
import type { DataPacket } from "../../../shared/lib/readResource";

export type RankingMetric = "volume" | "long" | "short";
export type TermBasis = "last" | "settlement";
export type FuturesQuery =
  | { kind: "calendar"; product: string; month: string }
  | { kind: "settlement"; symbol: string; start: string; end: string }
  | { kind: "ranking"; symbol: string; day: string; metric: RankingMetric }
  | { kind: "spread"; a: string; b: string; period: string; count: number }
  | { kind: "term"; product: string; basis: TermBasis; at: string };
export interface CalendarDay {
  sessionsKnown?: boolean;
  day: string;
  trading: boolean;
  note: string;
  sessions: { label: string; start: string; end: string }[];
}
export interface SettlementRow {
  day: string;
  price: number | null;
}
export interface RankingRow {
  rank: number;
  member: string;
  quantity: number;
  change: number | null;
}
export interface TermRow {
  observedAt?: string;
  exclusionReason?: string;
  symbol: string;
  code: string;
  expiry: string;
  unit: string;
  price: number | null;
  at: string | null;
}
export interface FuturesMetadata {
  retrievedAt?: string;
  source: string;
  unit: string;
  coverage: { start: string; end: string };
  availability: "available" | "not-published" | "no-coverage" | "closed";
}
export type FuturesDataset = FuturesMetadata &
  (
    | { kind: "calendar"; days: CalendarDay[] }
    | { kind: "settlement"; rows: SettlementRow[] }
    | { kind: "ranking"; rows: RankingRow[]; scope: string }
    | {
        kind: "spread";
        a: Candle[];
        b: Candle[];
        points?: { time: number; value: number }[];
      }
    | { kind: "term"; rows: TermRow[]; observedAt?: string }
  );
// The adapter validates external data and maps it to this frontend contract.
export interface FuturesDataSource {
  liveTermSnapshots?: boolean;
  supportedTermBases?: readonly TermBasis[];
  queryDate?: string;
  tradingDay: string;
  snapshotAt: string;
  query(
    query: FuturesQuery,
    signal: AbortSignal,
  ): Promise<DataPacket<FuturesDataset>>;
}
