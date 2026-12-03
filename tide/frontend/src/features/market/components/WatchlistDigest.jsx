import Icon from "../../../shared/ui/Icon.jsx";
import { summarizeWatchlist } from "../model/seriesAnalysis";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import { formatChange, formatPrice } from "../../../shared/lib/format.js";
import { marketTime } from "../../../shared/lib/formatTime";

export default function WatchlistDigest({ openRangeResearch }) {
  const { favorites, digest } = useMarketWorkspace();
  const { count, changeCount, result, stale, error, pending, generate } =
    digest;
  const summary = result ? summarizeWatchlist(result) : null;
  return (
    <section className="market-intelligence-content" aria-label="自选变化摘要">
      <div className="digest-controls">
        <span>{favorites.length} 个自选</span>
        <select
          aria-label="摘要时间范围"
          value={count}
          onChange={(event) => changeCount(Number(event.target.value))}
        >
          <option value={5}>最近 5 根日K</option>
          <option value={20}>最近 20 根日K</option>
          <option value={60}>最近 60 根日K</option>
        </select>
        <button
          className="button secondary"
          disabled={!favorites.length || pending}
          onClick={generate}
        >
          <Icon name="reset" size={14} />
          {pending ? "读取中" : result ? "刷新摘要" : "生成摘要"}
        </button>
      </div>
      {!favorites.length && (
        <p className="intelligence-caption">
          还没有自选合约。添加自选后再查看变化。
        </p>
      )}
      {favorites.length > 0 && !result && (
        <p className="intelligence-caption">
          {stale
            ? "自选列表已变化，请重新生成摘要。"
            : "选择时间范围后生成摘要。"}
        </p>
      )}
      {error && (
        <p role="alert" className="intelligence-error">
          {error}
        </p>
      )}
      {result && (
        <div aria-label="自选摘要结果">
          <p className="digest-range">
            {marketTime(result.times[0])} 至 {marketTime(result.times.at(-1))}
            <br />
            共同 {result.times.length} 根日K · 北京时间
          </p>
          <div className="digest-counts">
            <span>
              <b className="up">{summary.up}</b>上涨
            </span>
            <span>
              <b className="down">{summary.down}</b>下跌
            </span>
            <span>
              <b>{summary.flat}</b>持平
            </span>
            {summary.unavailable > 0 && (
              <span>
                <b>{summary.unavailable}</b>无法计算
              </span>
            )}
          </div>
          <p className="intelligence-caption">区间收盘变化幅度最大的合约</p>
          <div className="digest-rows">
            {summary.changed.map((row) => (
              <button
                key={row.contract.id}
                onClick={() =>
                  openRangeResearch(
                    row.contract,
                    result.period,
                    result.times[0],
                    result.times.at(-1),
                    "查看这一段自选变化",
                    row.candles,
                  )
                }
                aria-label={`研究自选变化 ${row.contract.name} ${row.contract.code}`}
              >
                <span>
                  <strong>{row.contract.name}</strong>
                  <small>{row.contract.code}</small>
                </span>
                <span>
                  <strong
                    className={row.stats.changePercent > 0 ? "up" : "down"}
                  >
                    {formatChange(row.stats.changePercent)}
                  </strong>
                  <small>
                    持仓变化 {formatPrice(row.stats.positionChange)} 手
                  </small>
                </span>
                <Icon name="arrow" size={13} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
