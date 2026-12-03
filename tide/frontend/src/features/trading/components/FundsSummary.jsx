import { formatPrice } from "../../../shared/lib/format";

export default function FundsSummary({ funds, expanded = false }) {
  const values = [
    ["账户权益", funds?.equity],
    ["可用资金", funds?.available],
    ["占用保证金", funds?.margin],
    ["冻结资金", funds?.frozen],
    ["持仓盈亏", funds?.positionProfit],
    [
      "风险度",
      funds && Number.isFinite(funds.margin) && funds.equity > 0
        ? `${((funds.margin / funds.equity) * 100).toFixed(2)}%`
        : null,
    ],
  ];
  if (expanded)
    values.push(
      ["平仓盈亏", funds?.closeProfit],
      ["当日手续费", funds?.commission],
      ["当日入金", funds?.deposit],
      ["当日出金", funds?.withdraw],
    );
  return (
    <section
      className={`trading-funds ${expanded ? "expanded" : ""}`}
      aria-label="账户资金摘要"
    >
      {values.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>
            {typeof value === "number" ? formatPrice(value, 2) : (value ?? "—")}
          </strong>
        </div>
      ))}
    </section>
  );
}
