import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice, formatChange } from "../../../shared/lib/format.js";
export default function InstrumentSummary({
  contract,
  isFavorite,
  onToggleFavorite,
  focus,
  onToggleFocus,
  onAnalyze,
  alertAction,
}) {
  const number = (value) => formatPrice(value, contract.decimals);
  const dirClass =
    contract.change > 0 ? "up" : contract.change < 0 ? "down" : "";
  return (
    <>
      <div className="instrument-header">
        <div className="instrument-identity">
          <div className="instrument-title">
            <h2>
              {contract.name} <span>{contract.code}</span>
            </h2>
            <span className="exchange-label">{contract.exchange}</span>
            <button
              className={`icon-button favorite-button ${isFavorite ? "is-favorite" : ""}`}
              aria-label={isFavorite ? "取消当前合约自选" : "添加当前合约自选"}
              aria-pressed={isFavorite}
              onClick={onToggleFavorite}
            >
              <Icon name="star" size={17} />
            </button>
          </div>
          <div className="instrument-price">
            <strong className={dirClass}>{number(contract.price)}</strong>
            <span className={`quote-change-pill ${dirClass}`}>
              {formatChange(contract.change)}
            </span>
            <small>{contract.unit}</small>
          </div>
        </div>
        <div className="instrument-actions">
          {alertAction}
          <button
            className="market-ai-button"
            onClick={onAnalyze}
            aria-label={`AI 分析 ${contract.name} ${contract.code}`}
          >
            <Icon name="agent" size={15} />
            AI 分析
          </button>
          <button
            className="icon-button expand-button"
            onClick={onToggleFocus}
            aria-label={focus ? "退出专注看盘" : "专注看盘"}
            aria-pressed={focus}
          >
            <Icon name="expand" size={17} />
          </button>
        </div>
      </div>
      <div className="instrument-stats">
        <div>
          <span>开盘</span>
          <strong>{number(contract.open)}</strong>
        </div>
        <div>
          <span>最高</span>
          <strong className="up">{number(contract.high)}</strong>
        </div>
        <div>
          <span>最低</span>
          <strong className="down">{number(contract.low)}</strong>
        </div>
        <div>
          <span>成交量</span>
          <strong>
            {contract.volume}
            <small>手</small>
          </strong>
        </div>
        <div>
          <span>持仓量</span>
          <strong>
            {contract.position}
            <small>手</small>
          </strong>
        </div>
      </div>
    </>
  );
}
