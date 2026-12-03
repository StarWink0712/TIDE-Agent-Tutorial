import { useState } from "react";
import { useMarketData } from "../api/MarketDataContext";
import { useFuturesQuery } from "../api/FuturesDataContext";
import { calculateSpread, spreadEligibility } from "../model/futuresResearch";
import { periods } from "../../charts/model/periods";
import { formatPrice } from "../../../shared/lib/format.js";
import { marketTime } from "../../../shared/lib/formatTime";
import ResearchLineChart from "../../charts/components/ResearchLineChart.jsx";
import FuturesDataView from "./FuturesDataView.jsx";
import SpreadPresets from "./SpreadPresets.jsx";
import ResearchExportButton from "./ResearchExportButton";
import { exportSpreadSnapshot } from "../model/researchExport";

export default function SpreadResearch({ openRangeResearch }) {
  const { contracts } = useMarketData();
  const months = contracts
    .filter((item) => item.kind === "future")
    .sort((a, b) => (a.expiryDate || "").localeCompare(b.expiryDate || ""));
  const comparable = months.filter((item) => item.unit);
  const initialA =
    comparable.find((item) =>
      comparable.some((other) => !spreadEligibility(item, other)),
    ) || months[0];
  const [selected, setSelection] = useState({
    a: "",
    b: "",
    period: "日K",
    count: 20,
  });
  const selection = selected.a
    ? selected
    : {
        ...selected,
        a: initialA?.id || "",
        b:
          (
            initialA &&
            months.find((item) => !spreadEligibility(initialA, item))
          )?.id || "",
      };
  const [query, setQuery] = useState(null);
  const a = months.find((item) => item.id === selection.a);
  const b = months.find((item) => item.id === selection.b);
  const eligible = a && b ? spreadEligibility(a, b) : "请选择 A、B 两个合约。";
  const resource = useFuturesQuery(query);
  const data = resource.packet?.data;
  let rows = [],
    error = "";
  if (query && a && b && data?.kind === "spread") {
    try {
      rows = calculateSpread(a, b, data.a, data.b, query.count);
      if (data.points) {
        rows = rows.map((row, index) => ({
          ...row,
          value: data.points[index].value,
        }));
      }
    } catch (failure) {
      error = failure.message;
    }
  }
  const change = (next) => {
    setSelection(next);
    setQuery(null);
  };
  const decimal = Math.max(a?.decimals || 0, b?.decimals || 0);
  return (
    <section className="futures-research" aria-label="跨期价差研究">
      <SpreadPresets
        selection={selection}
        canSave={!eligible}
        load={(preset) => {
          const first = months.find((item) => item.id === preset.a),
            second = months.find((item) => item.id === preset.b);
          if (!first || !second) return "组合合约当前不可用。";
          const reason = spreadEligibility(first, second);
          if (reason) return reason;
          change({
            a: preset.a,
            b: preset.b,
            period: preset.period,
            count: preset.count,
          });
          return "";
        }}
      />
      <div className="futures-controls futures-leg-controls">
        <label>
          A 腿
          <select
            aria-label="价差 A 腿"
            value={selection.a}
            onChange={(event) => {
              const next = months.find(
                (item) => item.id === event.target.value,
              );
              change({
                ...selection,
                a: event.target.value,
                b:
                  b?.productKey === next.productKey && b.id !== next.id
                    ? b.id
                    : months.find(
                        (item) =>
                          item.productKey === next.productKey &&
                          item.id !== next.id,
                      )?.id || "",
              });
            }}
          >
            {months.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} {item.code}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button secondary"
          disabled={!a || !b}
          onClick={() =>
            change({ ...selection, a: selection.b, b: selection.a })
          }
        >
          互换 A/B
        </button>
        <label>
          B 腿
          <select
            aria-label="价差 B 腿"
            value={selection.b}
            onChange={(event) =>
              change({ ...selection, b: event.target.value })
            }
          >
            <option value="">选择同品种合约</option>
            {months
              .filter(
                (item) =>
                  item.productKey === a?.productKey && item.id !== a?.id,
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} {item.code}
                </option>
              ))}
          </select>
        </label>
        <label>
          周期
          <select
            aria-label="价差周期"
            value={selection.period}
            onChange={(event) =>
              change({ ...selection, period: event.target.value })
            }
          >
            {periods.map((period) => (
              <option key={period}>{period}</option>
            ))}
          </select>
        </label>
        <label>
          范围
          <select
            aria-label="价差样本范围"
            value={selection.count}
            onChange={(event) =>
              change({ ...selection, count: Number(event.target.value) })
            }
          >
            <option value={20}>最近 20 个共同点</option>
            <option value={60}>最近 60 个共同点</option>
            <option value={0}>全部共同样本</option>
          </select>
        </label>
        <button
          className="button primary"
          disabled={!!eligible}
          onClick={() => setQuery({ kind: "spread", ...selection })}
        >
          计算价差
        </button>
      </div>
      <div className="futures-formula">
        <span>SPREAD / A − B</span>
        <h3>
          {a?.code || "A"} − {b?.code || "B"}
        </h3>
        <p>同周期收盘价相减 · {a?.unit || "未选择单位"}</p>
      </div>
      {eligible && <p className="futures-note">{eligible}</p>}
      {!query && !eligible && (
        <p className="futures-empty">选择周期与共同样本范围，计算跨期价差。</p>
      )}
      {query && (
        <FuturesDataView resource={resource} title="价差行情">
          {error && (
            <p className="futures-error" role="alert">
              {error}
            </p>
          )}
          {rows.length > 0 && (
            <div aria-label="价差计算结果">
              <div className="futures-result-bar">
                <span>
                  {marketTime(rows[0].time)} 至 {marketTime(rows.at(-1).time)} ·{" "}
                  {rows.length} 个共同时间点
                </span>
                <strong>
                  末值 {formatPrice(rows.at(-1).value, decimal)} {a.unit}
                </strong>
                <ResearchExportButton
                  disabled={resource.pending || !!resource.error || !!error}
                  filename={`tide-spread-${a.code}-${b.code}`}
                  createDocument={() =>
                    exportSpreadSnapshot(query, resource.packet, rows)
                  }
                />
              </div>
              <ResearchLineChart
                label="跨期价差曲线"
                unit={a.unit}
                decimals={decimal}
                zero
                points={rows.map((row) => ({
                  x: row.time,
                  label: marketTime(row.time),
                  value: row.value,
                }))}
              />
              <div className="futures-controls">
                <button
                  className="text-button"
                  onClick={() =>
                    openRangeResearch(
                      a,
                      query.period,
                      rows[0].time,
                      rows.at(-1).time,
                      `查看 ${a.code} − ${b.code} 价差中的 A 腿行情`,
                      rows.map((row) => row.left),
                    )
                  }
                >
                  研究 A 腿
                </button>
                <button
                  className="text-button"
                  onClick={() =>
                    openRangeResearch(
                      b,
                      query.period,
                      rows[0].time,
                      rows.at(-1).time,
                      `查看 ${a.code} − ${b.code} 价差中的 B 腿行情`,
                      rows.map((row) => row.right),
                    )
                  }
                >
                  研究 B 腿
                </button>
              </div>
              <div className="futures-table-scroll">
                <table className="futures-table">
                  <thead>
                    <tr>
                      <th>时间（北京时间）</th>
                      <th>A · {a.code}</th>
                      <th>B · {b.code}</th>
                      <th>A − B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.time}>
                        <td>{marketTime(row.time)}</td>
                        <td>{formatPrice(row.a, a.decimals)}</td>
                        <td>{formatPrice(row.b, b.decimals)}</td>
                        <td>{formatPrice(row.value, decimal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </FuturesDataView>
      )}
    </section>
  );
}
