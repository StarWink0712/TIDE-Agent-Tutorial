import { useState } from "react";
import DataState from "../../../shared/ui/DataState.jsx";
import { useAccountHistory, useReview } from "../model/ReviewContext";
import { useTrading } from "../model/TradingContext";
import { analyzeHistory } from "../model/review";
import { offsetLabels } from "../model/trading";
import ResearchLineChart from "../../charts/components/ResearchLineChart.jsx";
import TradeReplay from "./TradeReplay.jsx";
import ReviewExportDialog from "./ReviewExportDialog.jsx";

const money = (value) =>
  value === null
    ? "—"
    : value.toLocaleString("zh-CN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const percent = (value) =>
  value === null ? "—" : `${(value * 100).toFixed(2)}%`;
export default function AccountAnalytics({ renderChart }) {
  const resource = useAccountHistory();
  return (
    <DataState
      resource={resource}
      title="账户历史"
      unavailable="尚未接入账户历史记录"
    >
      {resource.packet && (
        <Analytics history={resource.packet.data} renderChart={renderChart} />
      )}
    </DataState>
  );
}
function Analytics({ history, renderChart }) {
  const { activeAccount } = useTrading();
  const { notes } = useReview();
  const [scope, setScope] = useState({ ...history.coverage, product: "" });
  const [tab, setTab] = useState("days");
  const [curve, setCurve] = useState("equity");
  const [trade, setTrade] = useState(null);
  const [exporting, setExporting] = useState(false);
  const analytics = analyzeHistory(history, scope);
  const products = Array.from(
    new Map(
      history.days.flatMap((day) =>
        (day.products || []).map((item) => [item.key, item.name]),
      ),
    ),
  );
  const changeScope = (key, value) => {
    setScope({ ...scope, [key]: value });
    setTrade(null);
  };
  const points =
    !scope.product && curve === "nav" ? analytics.nav : analytics.points;
  return (
    <section className="trading-analytics" aria-label="统计与复盘">
      <div className="trading-review-filters trading-form">
        <label>
          起始交易日
          <input
            type="date"
            value={scope.start}
            onChange={(e) => changeScope("start", e.target.value)}
          />
        </label>
        <label>
          截止交易日
          <input
            type="date"
            value={scope.end}
            onChange={(e) => changeScope("end", e.target.value)}
          />
        </label>
        <label>
          复盘品种
          <select
            value={scope.product}
            onChange={(e) => changeScope("product", e.target.value)}
          >
            <option value="">全部品种</option>
            {products.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button secondary"
          disabled={!scope.start || !scope.end || scope.start > scope.end}
          onClick={() => setExporting(true)}
        >
          导出复盘
        </button>
      </div>
      <p className="trading-caption">
        覆盖 {history.coverage.start} 至 {history.coverage.end} ·{" "}
        {history.currency}
      </p>
      {analytics.gaps.length > 0 && (
        <div className="trading-error" role="status">
          {analytics.gaps.map((gap) => (
            <p key={gap}>{gap}</p>
          ))}
        </div>
      )}
      <div className="trading-review-metrics">
        <button onClick={() => setTab("days")}>
          <span>{scope.product ? "品种净盈亏" : "区间交易净盈亏"}</span>
          <strong className={analytics.net >= 0 ? "up" : "down"}>
            {money(analytics.net)}
          </strong>
          <small>已扣手续费</small>
        </button>
        <button onClick={() => setTab("fees")}>
          <span>手续费</span>
          <strong>{money(analytics.commission)}</strong>
          <small>查看每日费用</small>
        </button>
        {scope.product ? (
          <button onClick={() => setTab("trades")}>
            <span>成交手数</span>
            <strong>
              {analytics.trades.reduce((sum, item) => sum + item.volume, 0)}
            </strong>
            <small>{analytics.trades.length} 笔成交</small>
          </button>
        ) : (
          <>
            <button
              onClick={() => {
                setCurve("nav");
                setTab("days");
              }}
            >
              <span>时间加权收益</span>
              <strong>{percent(analytics.returnRate)}</strong>
              <small>现金流分段链接</small>
            </button>
            <button
              onClick={() => {
                setCurve("nav");
                setTab("days");
              }}
            >
              <span>最大净值回撤</span>
              <strong>{percent(analytics.drawdown)}</strong>
              <small>所选区间估值点</small>
            </button>
          </>
        )}
      </div>
      <div className="trading-review-curve">
        <div className="trading-review-curve-heading">
          <h3>
            {scope.product
              ? "累计品种净盈亏"
              : curve === "nav"
                ? "资金流调整净值"
                : "账户权益"}
          </h3>
          {!scope.product && (
            <div className="trading-actions">
              <button
                className="text-button"
                aria-pressed={curve === "equity"}
                onClick={() => setCurve("equity")}
              >
                权益曲线
              </button>
              <button
                className="text-button"
                aria-pressed={curve === "nav"}
                onClick={() => setCurve("nav")}
              >
                净值曲线
              </button>
            </div>
          )}
        </div>
        {points.length ? (
          <ResearchLineChart
            points={points}
            label={
              scope.product
                ? "品种累计盈亏曲线"
                : curve === "nav"
                  ? "账户净值曲线"
                  : "账户权益曲线"
            }
            unit={!scope.product && curve === "nav" ? "净值" : history.currency}
            decimals={!scope.product && curve === "nav" ? 4 : 2}
          />
        ) : (
          <div className="trading-empty">暂无可绘制的完整记录</div>
        )}
        <p className="trading-caption">
          {analytics.reason ||
            "净盈亏 = 期末权益 − 期初权益 − 入金 + 出金；收益按现金流前后估值分段计算。"}
        </p>
        {!scope.product && (
          <p className="trading-caption">
            区间入金 {money(analytics.deposit)} · 出金{" "}
            {money(analytics.withdraw)}
          </p>
        )}
      </div>
      <div
        className="trading-record-tabs"
        role="tablist"
        aria-label="复盘明细分类"
      >
        {[
          ["days", "每日明细"],
          ["products", "品种汇总"],
          ["trades", "成交明细"],
          ["fees", "费用明细"],
        ].map(([key, label]) => (
          <button
            role="tab"
            key={key}
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="trading-table-scroll"
        role="tabpanel"
        aria-label="复盘明细"
      >
        {(tab === "days" || tab === "fees") && (
          <table className="trading-table">
            <thead>
              <tr>
                <th>交易日</th>
                {tab === "days" && (
                  <>
                    <th>净盈亏</th>
                    {!scope.product && (
                      <>
                        <th>期末权益</th>
                        <th>入金 / 出金</th>
                      </>
                    )}
                  </>
                )}
                <th>手续费</th>
                <th>成交</th>
              </tr>
            </thead>
            <tbody>
              {analytics.rows.map((row) => (
                <tr key={row.day}>
                  <td>{row.day}</td>
                  {tab === "days" && (
                    <>
                      <td>{money(row.net)}</td>
                      {!scope.product && (
                        <>
                          <td>{money(row.closing)}</td>
                          <td>
                            {money(row.deposit)} / {money(row.withdraw)}
                          </td>
                        </>
                      )}
                    </>
                  )}
                  <td>{money(row.commission)}</td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => {
                        setScope({ ...scope, start: row.day, end: row.day });
                        setTab("trades");
                      }}
                    >
                      查看当日
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "products" && (
          <table className="trading-table">
            <thead>
              <tr>
                <th>品种</th>
                <th>已实现盈亏</th>
                <th>持仓盈亏变动</th>
                <th>手续费</th>
                <th>净盈亏</th>
                <th>手数</th>
              </tr>
            </thead>
            <tbody>
              {analytics.products
                .filter((item) => !scope.product || item.key === scope.product)
                .map((item) => (
                  <tr key={item.key}>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => changeScope("product", item.key)}
                      >
                        {item.name}
                      </button>
                    </td>
                    <td>{money(item.realized)}</td>
                    <td>{money(item.holdingChange)}</td>
                    <td>{money(item.commission)}</td>
                    <td>{money(item.net)}</td>
                    <td>{item.volume}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
        {tab === "trades" && (
          <table className="trading-table">
            <thead>
              <tr>
                <th>交易日 / 时间</th>
                <th>合约</th>
                <th>买卖 / 开平</th>
                <th>价格 / 手数</th>
                <th>手续费</th>
                <th>复盘</th>
              </tr>
            </thead>
            <tbody>
              {analytics.trades.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.tradingDay}
                    <small>{item.time.slice(11, 19)}</small>
                  </td>
                  <td>
                    {item.symbol}
                    <small>{item.orderId}</small>
                  </td>
                  <td>
                    {item.direction === "BUY" ? "买入" : "卖出"} /{" "}
                    {offsetLabels[item.offset]}
                  </td>
                  <td>
                    {item.price} / {item.volume}
                  </td>
                  <td>{money(item.commission)}</td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => setTrade(item)}
                    >
                      图表复盘
                    </button>
                    {notes[activeAccount.id]?.[item.id] && (
                      <small>有备注</small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {((tab === "trades" && !analytics.trades.length) ||
          (tab === "products" && !analytics.products.length) ||
          (!["products", "trades"].includes(tab) &&
            !analytics.rows.length)) && (
          <div className="trading-empty">没有符合筛选条件的记录</div>
        )}
      </div>
      {trade && (
        <TradeReplay
          key={trade.id}
          trade={trade}
          order={history.orders.find(
            (item) =>
              item.id === trade.orderId && item.accountId === activeAccount.id,
          )}
          renderChart={renderChart}
          close={() => setTrade(null)}
        />
      )}
      {exporting && (
        <ReviewExportDialog
          history={history}
          scope={scope}
          productName={products.find(([key]) => key === scope.product)?.[1]}
          close={() => setExporting(false)}
        />
      )}
    </section>
  );
}
