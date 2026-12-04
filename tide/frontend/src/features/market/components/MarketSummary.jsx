import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice, formatChange } from "../../../shared/lib/format.js";
const rankings = [
  {
    title: "涨幅领先",
    key: "change",
    direction: "desc",
    icon: "arrow",
  },
  {
    title: "跌幅领先",
    key: "change",
    direction: "asc",
    icon: "down",
  },
  {
    title: "成交活跃",
    key: "volumeValue",
    direction: "desc",
    icon: "chart",
  },
];

export default function MarketSummary({
  contracts,
  exchanges,
  favoriteCount,
  openContract,
  showRankings = false,
  actions = null,
}) {
  const mains = contracts.filter((contract) => contract.isMain);
  const priced = mains.filter((contract) => Number.isFinite(contract.change));
  const up = priced.filter((contract) => contract.change > 0).length;
  const down = priced.filter((contract) => contract.change < 0).length;
  const flat = priced.length - up - down;
  const missing = mains.length - priced.length;
  const totalVolume = mains.reduce(
    (sum, contract) => sum + contract.volumeValue,
    0,
  );
  return (
    <>
      <div className={`market-breadth-bar ${actions ? "with-actions" : ""}`}>
        <section className="market-breadth" aria-label="主力合约概况">
          <div>
            <span title={`${exchanges.length - 1} 家交易所`}>主力合约</span>
            <strong>
              {mains.length}
              <small>个</small>
            </strong>
          </div>
          <div role="group" aria-label="主力合约涨跌分布">
            <span title="主力合约最新价相对昨结算价的涨跌数量">主力涨跌</span>
            <strong>
              <b className="up">
                {priced.length ? up : "—"}
                <small>涨</small>
              </b>
              <i />
              <b className="down">
                {priced.length ? down : "—"}
                <small>跌</small>
              </b>
            </strong>
            {(priced.length > 0 || missing > 0) && (
              <small
                className="market-breadth-detail"
                title={
                  missing ? "缺少有效涨跌幅的合约未计入涨跌统计" : undefined
                }
              >
                {priced.length > 0 && `${flat} 平`}
                {priced.length > 0 && missing > 0 && " · "}
                {missing > 0 && `${missing} 未计入`}
              </small>
            )}
          </div>
          <div>
            <span>合计成交量</span>
            <strong>
              {formatPrice(totalVolume / 10000, 2)}
              <small>万手</small>
            </strong>
          </div>
          <div>
            <span>我的关注</span>
            <strong>
              {favoriteCount}
              <small>个</small>
            </strong>
          </div>
        </section>
        {actions && <div className="market-overview-actions">{actions}</div>}
      </div>
      {showRankings && (
        <section
          id="market-rankings"
          className="ranking-grid"
          aria-label="主力合约排行"
        >
          {rankings.map((ranking) => {
            const ranked = mains
              .filter((contract) => Number.isFinite(contract[ranking.key]))
              .sort(
                (a, b) =>
                  (a[ranking.key] - b[ranking.key]) *
                  (ranking.direction === "asc" ? 1 : -1),
              )
              .slice(0, 3);
            return (
              <article className="ranking-card panel" key={ranking.title}>
                <div className="ranking-heading">
                  <h2>
                    <Icon name={ranking.icon} size={15} />
                    {ranking.title}
                  </h2>
                </div>
                {ranked.map((contract, index) => (
                  <button
                    className="ranking-row"
                    key={contract.id}
                    onClick={() => openContract(contract.id)}
                  >
                    <span className="ranking-number">0{index + 1}</span>
                    <strong>{contract.name}</strong>
                    <small>{contract.code}</small>
                    <span className={contract.change > 0 ? "up" : "down"}>
                      {ranking.key === "volumeValue"
                        ? `${contract.volume}手`
                        : formatChange(contract.change)}
                    </span>
                    <Icon name="chevron" size={12} />
                  </button>
                ))}
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}
