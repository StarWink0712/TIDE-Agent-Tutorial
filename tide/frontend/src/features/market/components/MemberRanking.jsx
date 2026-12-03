import { useState } from "react";
import { useFuturesQuery, useFuturesSource } from "../api/FuturesDataContext";
import { formatPrice } from "../../../shared/lib/format.js";
import FuturesDataView from "./FuturesDataView.jsx";
import ResearchExportButton from "./ResearchExportButton";
import { exportRankingSnapshot } from "../model/researchExport";

const metrics = { volume: "成交排名", long: "多头排名", short: "空头排名" };
export default function MemberRanking({ contract }) {
  const source = useFuturesSource();
  const [query, setQuery] = useState({
    kind: "ranking",
    symbol: contract.id,
    day: source ? (source.queryDate ?? source.tradingDay) : "",
    metric: "volume",
  });
  const resource = useFuturesQuery(query.day ? query : null);
  const data = resource.packet?.data;
  const rows = data?.kind === "ranking" ? data.rows : [];
  return (
    <section className="futures-data-panel" aria-label="合约会员排名">
      <header className="futures-section-heading">
        <div>
          <h3>
            {contract.name} {contract.code} · {metrics[query.metric]}
          </h3>
          <p>交易日 {query.day || "未选择"}</p>
        </div>
        <ResearchExportButton
          disabled={!rows.length || resource.pending || !!resource.error}
          filename={`tide-ranking-${contract.code}-${query.day}-${query.metric}`}
          createDocument={() => exportRankingSnapshot(query, resource.packet)}
        />
      </header>
      <div className="futures-controls">
        <label>
          交易日
          <input
            aria-label="排名交易日"
            type="date"
            value={query.day}
            onChange={(event) =>
              setQuery({ ...query, day: event.target.value })
            }
          />
        </label>
        <div className="futures-segments" role="group" aria-label="排名口径">
          {Object.entries(metrics).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={query.metric === key}
              onClick={() => setQuery({ ...query, metric: key })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {!query.day && source ? (
        <p className="futures-empty">请选择交易日。</p>
      ) : (
        <FuturesDataView
          resource={resource}
          title="会员排名"
          empty={!rows.length}
        >
          <p className="futures-note">
            {data?.scope} · 当前返回 {rows.length} 位会员
          </p>
          <div className="futures-table-scroll">
            <table className="futures-table">
              <thead>
                <tr>
                  <th>名次</th>
                  <th>会员</th>
                  <th>
                    {query.metric === "volume" ? "成交量" : "持仓量"}（手）
                  </th>
                  <th>较上一交易日增减（手）</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.rank}-${row.member}`}>
                    <td>{row.rank}</td>
                    <td>{row.member}</td>
                    <td>{formatPrice(row.quantity)}</td>
                    <td>
                      {row.change === null
                        ? "—"
                        : `${row.change > 0 ? "+" : ""}${formatPrice(row.change)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FuturesDataView>
      )}
      <p className="futures-note">
        会员排名不等于逐账户持仓；未提供的增减值显示为横线。
      </p>
    </section>
  );
}
