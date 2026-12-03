import { formatChange, formatPrice } from "../../../shared/lib/format.js";
import { marketTime } from "../../../shared/lib/formatTime";
import { periods } from "../../charts/model/periods.js";
import { useSeriesAnalysis } from "../model/useSeriesAnalysis";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import ComparisonPresets from "./ComparisonPresets.jsx";

const colors = ["var(--accent)", "var(--warning)", "var(--down)", "var(--up)"];
function ComparisonChart({ result }) {
  const lines = result.rows.map((row, index) => ({
    code: row.contract.code,
    color: colors[index],
    values:
      row.stats.first.close === 0
        ? []
        : row.candles.map(
            (candle) => (candle.close / row.stats.first.close - 1) * 100,
          ),
  }));
  const values = lines.flatMap((line) => line.values);
  if (!values.length) return <p>首根收盘价为 0，无法绘制相对变化曲线。</p>;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const y = (value) => 155 - ((value - min) / span) * 130;
  return (
    <div className="comparison-chart">
      <svg
        viewBox="0 0 800 190"
        role="img"
        aria-label="合约相对首根收盘价变化对比图"
      >
        <line
          x1="52"
          x2="775"
          y1={y(0)}
          y2={y(0)}
          stroke="var(--line-strong)"
          strokeDasharray="4 4"
        />
        <text x="2" y="24">
          {max.toFixed(2)}%
        </text>
        <text x="2" y="155">
          {min.toFixed(2)}%
        </text>
        {lines.map((line) => (
          <polyline
            key={line.code}
            fill="none"
            stroke={line.color}
            strokeWidth="2"
            points={line.values
              .map(
                (value, index) =>
                  `${52 + (index / (result.times.length - 1)) * 723},${y(value)}`,
              )
              .join(" ")}
          />
        ))}
        <text x="52" y="182">
          {result.rows[0].candles[0].label}
        </text>
        <text x="775" y="182" textAnchor="end">
          {result.rows[0].candles.at(-1).label}
        </text>
      </svg>
      <div className="comparison-legend">
        {lines.map((line) => (
          <span key={line.code}>
            <i style={{ background: line.color }} />
            {line.code}
            {!line.values.length && "（无法归一化）"}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function ContractComparison({
  contracts,
  dataSource,
  openRangeResearch,
}) {
  const { comparisonScope, setComparisonScope } = useMarketWorkspace();
  const { period, count } = comparisonScope;
  const setPeriod = (value) =>
    setComparisonScope((current) => ({ ...current, period: value }));
  const setCount = (value) =>
    setComparisonScope((current) => ({ ...current, count: value }));
  const { result, error, pending, generate, clear } = useSeriesAnalysis(
    dataSource,
    contracts,
    period,
    count,
  );
  return (
    <div className="comparison-content">
      <ComparisonPresets canSave onLoad={clear} />
      <div className="comparison-subtitle">
        <span>区间对比</span>
        <span>{contracts.map((contract) => contract.code).join(" / ")}</span>
      </div>
      <div className="comparison-controls">
        <label>
          周期
          <select
            aria-label="对比周期"
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value);
              clear();
            }}
          >
            {periods.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          范围
          <select
            aria-label="对比样本范围"
            value={count}
            onChange={(event) => {
              setCount(Number(event.target.value));
              clear();
            }}
          >
            <option value={20}>最近 20 根</option>
            <option value={60}>最近 60 根</option>
            <option value={0}>全部共同样本</option>
          </select>
        </label>
        <button
          className="button primary"
          onClick={generate}
          disabled={pending}
        >
          {pending ? "读取中" : "生成对比"}
        </button>
      </div>
      {error && (
        <p className="intelligence-error" role="alert">
          {error}
        </p>
      )}
      {!result && !error && (
        <div className="comparison-empty">
          <h3>放到同一段时间里看</h3>
          <p>选择周期和范围，比较合约在共同区间内的变化。</p>
        </div>
      )}
      {result && (
        <div aria-label="合约对比结果">
          <p className="digest-range">
            {marketTime(result.times[0])} 至 {marketTime(result.times.at(-1))} ·
            共同 {result.times.length} 根样本
          </p>
          <ComparisonChart result={result} />
          <div className="comparison-table-wrap">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th>合约</th>
                  <th>首尾收盘变化</th>
                  <th>区间振幅</th>
                  <th>累计成交（手）</th>
                  <th>持仓变化（手）</th>
                  <th>研究</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.contract.id}>
                    <td>
                      {row.contract.name}
                      <small>
                        {row.contract.code}
                        {row.contract.kind === "continuous" && " · 主连"}
                      </small>
                    </td>
                    <td>
                      {row.stats.changePercent === null
                        ? "不可计算"
                        : formatChange(row.stats.changePercent)}
                    </td>
                    <td>
                      {row.stats.amplitude === null
                        ? "不可计算"
                        : `${row.stats.amplitude.toFixed(2)}%`}
                    </td>
                    <td>{formatPrice(row.stats.volume)}</td>
                    <td>{formatPrice(row.stats.positionChange)}</td>
                    <td>
                      <button
                        className="text-button"
                        aria-label={`研究对比合约 ${row.contract.name} ${row.contract.code}`}
                        onClick={() => {
                          openRangeResearch(
                            row.contract,
                            result.period,
                            result.times[0],
                            result.times.at(-1),
                            "进一步查看对比中的这段行情",
                            row.candles,
                          );
                        }}
                      >
                        查看依据
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="comparison-conclusion">
            本次比较 {result.rows.length}{" "}
            个合约的共同区间。收盘变化以各自首根收盘价为基准；振幅为（区间最高 −
            最低）÷ 首根收盘价。点击“查看依据”可带着相同区间继续研究。
          </p>
        </div>
      )}
      <p className="intelligence-caption">
        成交单位为手，不同品种的每手乘数不同；主连包含换月影响。
      </p>
    </div>
  );
}
