import { formatPrice } from "../../../shared/lib/format";

export default function FundsSummary({ funds, expanded = false }) {
  const riskRatio =
    funds && Number.isFinite(funds.margin) && funds.equity > 0
      ? (funds.margin / funds.equity) * 100
      : null;
  const values = [
    { label: "账户权益", value: funds?.equity },
    { label: "可用资金", value: funds?.available },
    { label: "占用保证金", value: funds?.margin },
    { label: "冻结资金", value: funds?.frozen },
    { label: "持仓盈亏", value: funds?.positionProfit, signed: true },
    {
      label: "风险度",
      value: riskRatio !== null ? `${riskRatio.toFixed(2)}%` : null,
      warn: riskRatio !== null && riskRatio >= 70,
    },
  ];
  if (expanded)
    values.push(
      { label: "平仓盈亏", value: funds?.closeProfit, signed: true },
      { label: "当日手续费", value: funds?.commission },
      { label: "当日入金", value: funds?.deposit },
      { label: "当日出金", value: funds?.withdraw },
    );
  return (
    <section
      className={`trading-funds ${expanded ? "expanded" : ""}`}
      aria-label="账户资金摘要"
    >
      {values.map(({ label, value, signed, warn }) => {
        const tone =
          signed && typeof value === "number"
            ? value > 0
              ? "up"
              : value < 0
                ? "down"
                : ""
            : warn
              ? "warn"
              : "";
        const formatted =
          typeof value === "number"
            ? `${signed && value > 0 ? "+" : ""}${formatPrice(value, 2)}`
            : (value ?? "—");
        return (
          <div key={label}>
            <span>{label}</span>
            <strong className={tone}>{formatted}</strong>
          </div>
        );
      })}
    </section>
  );
}
