import { useState } from "react";
import { useFuturesSource, useFuturesQuery } from "../api/FuturesDataContext";
import { validDate } from "../model/futuresResearch";
import { formatPrice } from "../../../shared/lib/format.js";
import { downloadText } from "../../../shared/lib/downloadText";
import ResearchLineChart from "../../charts/components/ResearchLineChart.jsx";
import FuturesDataView from "./FuturesDataView.jsx";

export default function SettlementHistory({ contract }) {
  const source = useFuturesSource();
  const [query, setQuery] = useState({
    kind: "settlement",
    symbol: contract.id,
    start: source
      ? `${(source.queryDate ?? source.tradingDay).slice(0, 7)}-01`
      : "",
    end: source ? (source.queryDate ?? source.tradingDay) : "",
  });
  const [start, setStart] = useState(query.start);
  const [end, setEnd] = useState(query.end);
  const [error, setError] = useState("");
  const resource = useFuturesQuery(query);
  const data = resource.packet?.data;
  const rows = data?.kind === "settlement" ? data.rows : [];
  return (
    <section className="futures-data-panel" aria-label="合约结算价">
      <header className="futures-section-heading">
        <div>
          <h3>
            {contract.name} {contract.code} · 每日结算价
          </h3>
          <p>
            {query.start} 至 {query.end}
          </p>
        </div>
        <button
          className="button secondary"
          disabled={!rows.length || resource.pending}
          onClick={() => {
            try {
              downloadText(
                `tide-settlement-${contract.code}-${query.start}-${query.end}.json`,
                JSON.stringify(
                  {
                    schemaVersion: 1,
                    contract: contract.id,
                    start: query.start,
                    end: query.end,
                    source: data.source,
                    unit: data.unit,
                    updatedAt: resource.packet.updatedAt,
                    retrievedAt: data.retrievedAt ?? null,
                    coverage: data.coverage,
                    rows: rows.map(({ day, price }) => ({ day, price })),
                  },
                  null,
                  2,
                ),
                "application/json",
              );
              setError("");
            } catch {
              setError("导出失败，请重试。");
            }
          }}
        >
          导出 JSON
        </button>
      </header>
      <form
        className="futures-controls"
        onSubmit={(event) => {
          event.preventDefault();
          if (!validDate(start) || !validDate(end) || start > end) {
            setError("请选择有效的起止日期，结束日期不能早于开始日期。");
            return;
          }
          setError("");
          setQuery({ ...query, start, end });
        }}
      >
        <label>
          开始日期
          <input
            aria-label="结算价开始日期"
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          结束日期
          <input
            aria-label="结算价结束日期"
            type="date"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <button className="button primary" type="submit">
          查询结算价
        </button>
      </form>
      {error && (
        <p className="futures-error" role="alert">
          {error}
        </p>
      )}
      <FuturesDataView resource={resource} title="结算价" empty={!rows.length}>
        <ResearchLineChart
          label={`${contract.code} 每日结算价曲线`}
          unit={contract.unit}
          decimals={contract.decimals}
          points={rows.map((row) => ({
            x: Date.parse(`${row.day}T00:00:00+08:00`),
            label: row.day,
            value: row.price,
          }))}
        />
        <div className="futures-table-scroll">
          <table className="futures-table">
            <thead>
              <tr>
                <th>交易日</th>
                <th>结算价{contract.unit && `（${contract.unit}）`}</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.day}>
                  <td>{row.day}</td>
                  <td>
                    {row.price === null
                      ? "—"
                      : formatPrice(row.price, contract.decimals)}
                  </td>
                  <td>{row.price === null ? "价格缺失" : "已发布"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FuturesDataView>
      <p className="futures-note">
        结算价为合约行情数据；账户结算单请在账户页查看。
      </p>
    </section>
  );
}
