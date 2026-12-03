import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice } from "../../../shared/lib/format";
import { useTrading } from "../model/TradingContext";
import {
  closeAvailability,
  maskAccount,
  offsetLabels,
  splitClose,
  validateOrder,
} from "../model/trading";
import { preferencePrice, dailyLossMessage } from "../model/protection";

export default function OrderTicket({ contract, book, closePosition }) {
  const {
    workspace,
    activeAccount,
    accountResource,
    settings,
    snapshotReady,
    submitOrder,
  } = useTrading();
  const split = splitClose(contract.exchangeId);
  const orders = workspace.orders.filter(
    (item) => item.accountId === activeAccount.id,
  );
  let initialOffset = "OPEN";
  if (closePosition) {
    initialOffset = "CLOSE";
    if (split)
      initialOffset =
        closeAvailability(closePosition, "CLOSEYESTERDAY", orders) > 0
          ? "CLOSEYESTERDAY"
          : "CLOSETODAY";
  }
  const [draft, setDraft] = useState({
    symbol: contract.id,
    direction: closePosition?.side === "BUY" ? "SELL" : "BUY",
    offset: initialOffset,
    price: preferencePrice(
      contract,
      book,
      closePosition?.side === "BUY" ? "SELL" : "BUY",
      settings.preferences,
    ),
    volume: closePosition
      ? String(closeAvailability(closePosition, initialOffset, orders))
      : String(settings.preferences.defaultVolume),
  });
  const [confirming, setConfirming] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const positions = accountResource.packet?.data.positions || [];
  const lossMessage = dailyLossMessage(
    accountResource.packet?.data.funds,
    settings,
  );
  const position = positions.find(
    (item) => item.symbol === contract.id && item.side !== draft.direction,
  );
  const canOperate =
    activeAccount.mode === "preview" && !workspace.readOnly && snapshotReady;
  let submitLabel = "核对委托";
  if (activeAccount.mode !== "preview") submitLabel = "账户未连接";
  if (workspace.readOnly) submitLabel = "只读模式";
  const update = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setError("");
    setNotice("");
  };
  return (
    <section className="trading-ticket panel" aria-label="下单板">
      <header>
        <h2>
          委托下单 <Icon name="trade" size={19} />
        </h2>
        <p>
          {contract.name} <strong>{contract.code}</strong>
        </p>
      </header>
      <div className="trading-book-mini" aria-label="盘口填价">
        {[
          ["卖一", book.asks.find((item) => item.level === 1)],
          ["买一", book.bids.find((item) => item.level === 1)],
        ].map(([label, level]) => (
          <button
            key={label}
            disabled={!level}
            onClick={() => update("price", String(level.price))}
            aria-label={`使用${label}价`}
          >
            <span>{label}</span>
            <strong>
              {level ? formatPrice(level.price, contract.decimals) : "—"}
            </strong>
            <small>{level?.volume} 手</small>
          </button>
        ))}
      </div>
      <form
        className="trading-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const issue = validateOrder(
            draft,
            contract,
            activeAccount,
            positions,
            orders,
            workspace.readOnly,
            settings.protection,
          );
          setError(issue);
          if (!issue) setConfirming({ ...draft, id: crypto.randomUUID() });
        }}
      >
        <div className="trading-ticket-fields">
          <div className="trading-direction" role="group" aria-label="买卖方向">
            <button
              type="button"
              className="buy"
              aria-pressed={draft.direction === "BUY"}
              onClick={() => update("direction", "BUY")}
            >
              买入
            </button>
            <button
              type="button"
              className="sell"
              aria-pressed={draft.direction === "SELL"}
              onClick={() => update("direction", "SELL")}
            >
              卖出
            </button>
          </div>
          <div className="trading-form-grid">
            <label>
              开平
              <select
                value={draft.offset}
                onChange={(event) => update("offset", event.target.value)}
              >
                <option value="OPEN">开仓</option>
                {split ? (
                  <>
                    <option value="CLOSETODAY">平今</option>
                    <option value="CLOSEYESTERDAY">平昨</option>
                  </>
                ) : (
                  <option value="CLOSE">平仓</option>
                )}
              </select>
            </label>
            <label>
              价格类型
              <select defaultValue="limit">
                <option value="limit">限价</option>
                <option disabled>市价 · 待核验权限</option>
                <option disabled>最优一档 · 待核验权限</option>
              </select>
            </label>
          </div>
          <label>
            委托价格
            <div className="trading-price-input">
              <input
                aria-label="委托价格"
                type="number"
                step={contract.tick}
                value={draft.price}
                onChange={(event) => update("price", event.target.value)}
              />
              <span>{contract.unit}</span>
            </div>
          </label>
          <button
            type="button"
            className="text-button"
            onClick={() =>
              update(
                "price",
                preferencePrice(
                  contract,
                  book,
                  draft.direction,
                  settings.preferences,
                ),
              )
            }
          >
            按偏好填入限价
          </button>
          <div className="trading-price-bounds">
            <span>
              跌停 {formatPrice(contract.lowerLimit, contract.decimals)}
            </span>
            <span>
              涨停 {formatPrice(contract.upperLimit, contract.decimals)}
            </span>
          </div>
          <div className="trading-form-grid">
            <label>
              委托手数
              <input
                type="number"
                step="1"
                min="1"
                value={draft.volume}
                onChange={(event) => update("volume", event.target.value)}
              />
            </label>
            <label>
              有效方式
              <select defaultValue="day">
                <option value="day">当日有效</option>
                <option disabled>FAK · 待核验权限</option>
                <option disabled>FOK · 待核验权限</option>
              </select>
            </label>
          </div>
          <div className="trading-ticket-estimate">
            <span>{draft.offset === "OPEN" ? "可开手数" : "可平手数"}</span>
            <strong>
              {draft.offset === "OPEN"
                ? "待获取账户费率"
                : `${position ? closeAvailability(position, draft.offset, orders) : 0} 手`}
            </strong>
          </div>
          <p className="trading-caption">
            最小变动价位 {contract.tick} · {contract.multiplier}
          </p>
        </div>
        {error && (
          <p className="trading-error trading-ticket-feedback" role="alert">
            {error}
          </p>
        )}
        {lossMessage && (
          <p className="trading-error trading-ticket-feedback" role="status">
            {lossMessage}
          </p>
        )}
        {notice && (
          <p className="trading-notice trading-ticket-feedback" role="status">
            {notice}
          </p>
        )}
        <button
          className={`button trading-submit ${draft.direction === "BUY" ? "buy" : "sell"}`}
          type="submit"
          disabled={!canOperate}
        >
          {submitLabel}
          <Icon name="chevron" size={15} />
        </button>
      </form>
      {confirming && (
        <Modal
          title="核对委托"
          eyebrow="ORDER CONFIRMATION"
          close={() => setConfirming(null)}
          closeLabel="返回修改委托"
        >
          <dl className="trading-definition">
            <div>
              <dt>交易账户</dt>
              <dd>
                {activeAccount.name} ·{" "}
                {maskAccount(activeAccount.accountNumber)}
              </dd>
            </div>
            <div>
              <dt>合约</dt>
              <dd>
                {contract.name} {contract.code}
              </dd>
            </div>
            <div>
              <dt>操作</dt>
              <dd>
                {confirming.direction === "BUY" ? "买入" : "卖出"} /{" "}
                {offsetLabels[confirming.offset]}
              </dd>
            </div>
            <div>
              <dt>限价</dt>
              <dd>
                {formatPrice(Number(confirming.price), contract.decimals)}
              </dd>
            </div>
            <div>
              <dt>数量</dt>
              <dd>{confirming.volume} 手</dd>
            </div>
            <div>
              <dt>有效方式</dt>
              <dd>当日有效</dd>
            </div>
          </dl>
          {error && (
            <p className="trading-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setConfirming(null)}
            >
              返回修改
            </button>
            <button
              className="button primary"
              disabled={!canOperate}
              onClick={() => {
                const issue = submitOrder(confirming, contract, confirming.id);
                setError(issue);
                if (issue) return;
                setConfirming(null);
                setNotice("委托已保存，待发送。");
              }}
            >
              保存委托
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
