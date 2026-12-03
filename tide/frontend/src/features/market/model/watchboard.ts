export const boardColumns = {
  last: "最新价",
  bid: "买一",
  ask: "卖一",
  change: "涨跌幅",
  position: "持仓量",
};
export type BoardColumn = keyof typeof boardColumns;
export interface WatchboardBody {
  kind: "watchboard";
  symbols: string[];
  columns: BoardColumn[];
  period: "1分钟" | "日K";
}
