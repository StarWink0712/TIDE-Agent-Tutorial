import { useState } from "react";
import { useMarketData } from "../api/MarketDataContext";
import { useFuturesQuery, useFuturesSource } from "../api/FuturesDataContext";
import { alignTermStructure } from "../model/futuresResearch";
import { formatPrice } from "../../../shared/lib/format.js";
import FuturesDataView, { futuresTime } from "./FuturesDataView.jsx";
import ResearchLineChart from "../../charts/components/ResearchLineChart.jsx";
import ResearchExportButton from "./ResearchExportButton";
import { exportTermSnapshot } from "../model/researchExport";

export default function TermStructure() {
  const { contracts } = useMarketData();
  const source = useFuturesSource();
  const products = contracts.filter(
    (item, index, list) =>
      item.kind === "future" &&
      list.findIndex(
        (other) =>
          other.kind === "future" && other.productKey === item.productKey,
      ) === index,
  );
  const bases = source?.supportedTermBases || ["last", "settlement"];
  const latestSelection = source?.liveTermSnapshots
    ? "latest"
    : source?.snapshotAt || "";
  const firstProduct =
    products.find((item) => item.unit)?.productKey ||
    products[0]?.productKey ||
    "";
  const [query, setQuery] = useState({
    kind: "term",
    product: firstProduct,
    basis: bases[0],
    at:
      bases[0] === "settlement"
        ? source?.queryDate || source?.tradingDay || ""
        : latestSelection,
  });
  if (!query.product && firstProduct)
    setQuery({ ...query, product: firstProduct });
  const contract = products.find((item) => item.productKey === query.product);
  const resource = useFuturesQuery(query.product && query.at ? query : null);
  const data = resource.packet?.data;
  const rows =
    data?.kind === "term"
      ? alignTermStructure(data.rows, query.at, data.unit, data.observedAt)
      : [];
  const valid = rows.filter((row) => row.value !== null);
  return (
    <section className="futures-research" aria-label="期限结构研究">
      <div className="futures-controls">
        <label>
          品种
          <select
            aria-label="期限结构品种"
            value={query.product}
            onChange={(event) =>
              setQuery({ ...query, product: event.target.value })
            }
          >
            {products.map((item) => (
              <option key={item.productKey} value={item.productKey}>
                {item.exchange} / {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          价格口径
          <select
            aria-label="期限结构价格口径"
            value={query.basis}
            onChange={(event) =>
              setQuery({
                ...query,
                basis: event.target.value,
                at:
                  event.target.value === "last"
                    ? latestSelection
                    : source?.queryDate || source?.tradingDay || "",
              })
            }
          >
            <option value="last" disabled={!bases.includes("last")}>
              最新价快照
            </option>
            <option value="settlement" disabled={!bases.includes("settlement")}>
              每日结算价
            </option>
          </select>
        </label>
        {query.basis === "settlement" ? (
          <label>
            交易日
            <input
              aria-label="期限结构交易日"
              type="date"
              value={query.at}
              onChange={(event) =>
                setQuery({ ...query, at: event.target.value })
              }
            />
          </label>
        ) : (
          <label>
            快照时点
            <select
              aria-label="期限结构快照时点"
              value={query.at}
              onChange={(event) =>
                setQuery({ ...query, at: event.target.value })
              }
            >
              {source?.liveTermSnapshots && (
                <option value="latest">当前快照</option>
              )}
              {source && !source.liveTermSnapshots && (
                <option value={source.snapshotAt}>
                  {futuresTime(source.snapshotAt)}
                </option>
              )}
              {!source && <option value="">尚无快照</option>}
            </select>
          </label>
        )}
        {query.basis === "last" && source?.liveTermSnapshots && (
          <button
            className="button secondary"
            disabled={resource.pending || !resource.retry}
            onClick={resource.retry}
          >
            刷新快照
          </button>
        )}
      </div>
      <div className="futures-formula">
        <span>TERM STRUCTURE</span>
        <h3>
          {contract?.name || "未选择品种"} ·{" "}
          {query.basis === "last" ? "最新价" : "结算价"}
        </h3>
        <p>
          {data?.observedAt
            ? `观察于 ${futuresTime(data.observedAt)}`
            : futuresTime(query.at === "latest" ? "" : query.at)}{" "}
          · 按到期时间排列
        </p>
      </div>
      {!query.at && source ? (
        <p className="futures-empty">请选择交易日或快照时点。</p>
      ) : (
        <FuturesDataView
          resource={resource}
          title="期限结构"
          empty={!rows.length}
        >
          <div className="futures-result-bar">
            <span>
              返回 {rows.length} 个月份 · 同口径可用 {valid.length} 个 ·
              缺失或未对齐 {rows.length - valid.length} 个
            </span>
            <ResearchExportButton
              disabled={resource.pending || !!resource.error}
              filename={`tide-term-${query.product}-${query.basis}`}
              createDocument={() => exportTermSnapshot(query, resource.packet)}
            />
          </div>
          {valid.length >= 2 ? (
            <ResearchLineChart
              label="期限结构曲线"
              unit={data.unit}
              decimals={contract?.decimals || 0}
              points={rows
                .filter((row) => row.expiry)
                .map((row) => ({
                  x: Date.parse(`${row.expiry}T00:00:00+08:00`),
                  label: row.code,
                  value: row.value,
                }))}
            />
          ) : (
            <p className="futures-empty">
              可比较的有效价格不足 2 个，无法绘制期限结构。
            </p>
          )}
          <div className="futures-table-scroll">
            <table className="futures-table">
              <thead>
                <tr>
                  <th>月份合约</th>
                  <th>到期日</th>
                  <th>{query.basis === "last" ? "最新价" : "结算价"}</th>
                  <th>{data?.observedAt ? "报价更新时间" : "价格所属时点"}</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const displayedPrice = data.observedAt
                    ? row.price
                    : row.value;
                  return (
                    <tr key={row.symbol}>
                      <td>{row.code}</td>
                      <td>{row.expiry || "—"}</td>
                      <td>
                        {displayedPrice === null
                          ? "—"
                          : formatPrice(
                              displayedPrice,
                              contract?.decimals || 0,
                            )}
                      </td>
                      <td>{futuresTime(row.at)}</td>
                      <td>{row.reason || "已对齐"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="futures-note">
            缺失与未对齐月份保留空位，曲线不跨空位连接。
          </p>
        </FuturesDataView>
      )}
    </section>
  );
}
