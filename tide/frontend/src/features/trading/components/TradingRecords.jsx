import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { formatPrice } from "../../../shared/lib/format";
import { useTrading } from "../model/TradingContext";
import {
  cancelPreviewOrders,
  closeAvailability,
  isWorking,
  canCancel,
  offsetLabels,
  orderStatuses,
} from "../model/trading";
import DataState from "../../../shared/ui/DataState.jsx";
import ConditionalOrders from "./ConditionalOrders.jsx";
import ConditionEditor from "./ConditionEditor.jsx";

const tabs = {
  positions: "持仓",
  working: "未完成委托",
  orders: "全部委托",
  trades: "成交记录",
  conditions: "条件单",
  settlements: "历史结算",
  activity: "操作记录",
};
const clock = () =>
  new Date().toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
  });

export default function TradingRecords({
  openClose,
  initialTab = "positions",
  linkedOrderId,
  dismissLinkedOrder,
}) {
  const {
    accountResource,
    workspace,
    activeAccount,
    setWorkspace,
    snapshotReady,
  } = useTrading();
  const snapshot = accountResource.packet?.data;
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState("");
  const [cancelling, setCancelling] = useState(null);
  const [openedOrder, setSelectedOrder] = useState(null);
  const [protectPosition, setProtectPosition] = useState(null);
  const [statement, setStatement] = useState(null);
  const [date, setDate] = useState("");
  const isPreview = activeAccount.mode === "preview";
  const orders = (isPreview ? workspace.orders : snapshot?.orders || []).filter(
    (item) => item.accountId === activeAccount.id,
  );
  const matches = (symbol) =>
    symbol.toLowerCase().includes(query.trim().toLowerCase());
  const selectedOrder = orders.find(
    (item) => item.id === (openedOrder || linkedOrderId),
  );
  const positions = snapshot
    ? snapshot.positions.filter((item) =>
        matches(`${item.symbol} ${item.name}`),
      )
    : [];
  const visibleOrders = orders.filter(
    (item) => matches(item.symbol) && (tab !== "working" || isWorking(item)),
  );
  const trades = snapshot
    ? snapshot.trades.filter((item) => matches(item.symbol))
    : [];
  const settlements = snapshot
    ? snapshot.settlements.filter((item) => !date || item.date === date)
    : [];
  const events = isPreview ? workspace.events : [];
  const canOperate = isPreview && !workspace.readOnly && snapshotReady;
  return (
    <section className="trading-records panel" aria-label="交易记录">
      <div
        className="trading-record-tabs"
        role="tablist"
        aria-label="交易记录分类"
      >
        {Object.entries(tabs).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setTab(key);
              setQuery("");
            }}
          >
            {label}
            {key === "working" && (
              <span>{orders.filter(isWorking).length}</span>
            )}
          </button>
        ))}
      </div>
      <div className="trading-record-toolbar">
        <span>
          {snapshot ? snapshot.funds.tradingDay : "连接账户后获取记录"}
        </span>
        <div className="trading-actions">
          {["positions", "working", "orders", "trades"].includes(tab) && (
            <input
              aria-label="筛选交易记录"
              placeholder="筛选合约代码"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          {tab === "settlements" && (
            <>
              <input
                type="date"
                aria-label="结算交易日"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <button className="text-button" onClick={() => setDate("")}>
                全部日期
              </button>
            </>
          )}
          {(tab === "working" || tab === "orders") && (
            <button
              className="button secondary"
              disabled={!canOperate || !visibleOrders.some(canCancel)}
              onClick={() =>
                setCancelling(
                  visibleOrders.filter(canCancel).map((item) => item.id),
                )
              }
            >
              撤销当前筛选挂单
            </button>
          )}
        </div>
      </div>
      <div
        className="trading-table-scroll"
        role="tabpanel"
        aria-label={tabs[tab]}
      >
        <DataState
          resource={accountResource}
          title="交易记录"
          unavailable="交易账户未连接"
        >
          {tab === "conditions" && (
            <ConditionalOrders openOrder={(id) => setSelectedOrder(id)} />
          )}
          {tab === "positions" && (
            <table className="trading-table">
              <thead>
                <tr>
                  <th>合约</th>
                  <th>方向</th>
                  <th>今仓 / 昨仓</th>
                  <th>可平</th>
                  <th>开仓均价</th>
                  <th>持仓均价</th>
                  <th>持仓盈亏</th>
                  <th>保证金</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                      <small>{item.symbol}</small>
                    </td>
                    <td className={item.side === "BUY" ? "up" : "down"}>
                      {item.side === "BUY" ? "多头" : "空头"}
                    </td>
                    <td>
                      {item.today} / {item.yesterday}
                    </td>
                    <td>{closeAvailability(item, "CLOSE", orders)}</td>
                    <td>{formatPrice(item.openPrice, 2)}</td>
                    <td>{formatPrice(item.settlementPrice, 2)}</td>
                    <td className={item.profit >= 0 ? "up" : "down"}>
                      {formatPrice(item.profit, 2)}
                    </td>
                    <td>{formatPrice(item.margin, 2)}</td>
                    <td>
                      <button
                        className="text-button"
                        disabled={
                          !canOperate ||
                          closeAvailability(item, "CLOSE", orders) === 0
                        }
                        onClick={() => openClose(item)}
                      >
                        平仓
                      </button>
                      <button
                        className="text-button"
                        disabled={
                          !canOperate ||
                          closeAvailability(item, "CLOSE", orders) === 0
                        }
                        onClick={() => setProtectPosition(item)}
                      >
                        设置止盈止损
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {(tab === "orders" || tab === "working") && (
            <table className="trading-table">
              <thead>
                <tr>
                  <th>时间 / 委托号</th>
                  <th>合约</th>
                  <th>买卖 / 开平</th>
                  <th>委托价</th>
                  <th>委托 / 已成</th>
                  <th>状态</th>
                  <th>回报信息</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.time}
                      <small>{item.id.slice(0, 12)}</small>
                    </td>
                    <td>{item.symbol}</td>
                    <td>
                      {item.direction === "BUY" ? "买入" : "卖出"} /{" "}
                      {offsetLabels[item.offset]}
                    </td>
                    <td>{formatPrice(item.price, 2)}</td>
                    <td>
                      {item.volume} / {item.filled}
                    </td>
                    <td>
                      <span className={`trading-order-status ${item.status}`}>
                        {orderStatuses[item.status]}
                      </span>
                    </td>
                    <td className="trading-message-cell">{item.message}</td>
                    <td>
                      <div className="trading-actions">
                        <button
                          className="text-button"
                          onClick={() => setSelectedOrder(item.id)}
                        >
                          {item.status === "unknown" ? "核对详情" : "详情"}
                        </button>
                        <button
                          className="text-button"
                          disabled={!canOperate || !canCancel(item)}
                          onClick={() => setCancelling([item.id])}
                        >
                          撤单
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "trades" && (
            <table className="trading-table">
              <thead>
                <tr>
                  <th>成交时间</th>
                  <th>合约</th>
                  <th>买卖 / 开平</th>
                  <th>成交价格</th>
                  <th>手数</th>
                  <th>成交号</th>
                  <th>委托号</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((item) => (
                  <tr key={item.id}>
                    <td>{item.time}</td>
                    <td>{item.symbol}</td>
                    <td>
                      {item.direction === "BUY" ? "买入" : "卖出"} /{" "}
                      {offsetLabels[item.offset]}
                    </td>
                    <td>{formatPrice(item.price, 2)}</td>
                    <td>{item.volume}</td>
                    <td>{item.id}</td>
                    <td>{item.orderId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "settlements" && (
            <table className="trading-table">
              <thead>
                <tr>
                  <th>交易日</th>
                  <th>客户权益</th>
                  <th>当日盈亏</th>
                  <th>手续费</th>
                  <th>结算单</th>
                </tr>
              </thead>
              <tbody>
                {settlements.map((item) => (
                  <tr key={item.date}>
                    <td>{item.date}</td>
                    <td>{formatPrice(item.equity, 2)}</td>
                    <td>{formatPrice(item.profit, 2)}</td>
                    <td>{formatPrice(item.commission, 2)}</td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setStatement(item)}
                      >
                        查看原文
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "activity" && (
            <ul className="trading-event-list">
              {events.map((item) => (
                <li key={item.id}>
                  <time>{item.time}</time>
                  <span>{item.message}</span>
                </li>
              ))}
            </ul>
          )}
          {((tab === "positions" && !positions.length) ||
            (["working", "orders"].includes(tab) && !visibleOrders.length) ||
            (tab === "trades" && !trades.length) ||
            (tab === "settlements" && !settlements.length) ||
            (tab === "activity" && !events.length)) && (
            <div className="trading-empty">
              <p>暂无符合条件的记录</p>
            </div>
          )}
        </DataState>
      </div>
      {cancelling && (
        <Modal title="确认撤单" close={() => setCancelling(null)}>
          <p className="modal-description">
            账户「{activeAccount.name}」：撤销 {cancelling.length}{" "}
            笔未完成委托的剩余数量，已成交部分保留。
          </p>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setCancelling(null)}
            >
              返回
            </button>
            <button
              className="button primary"
              disabled={!canOperate}
              onClick={() => {
                setWorkspace((current) =>
                  cancelPreviewOrders(current, cancelling, clock()),
                );
                setCancelling(null);
              }}
            >
              确认撤销
            </button>
          </div>
        </Modal>
      )}
      {protectPosition && (
        <ConditionEditor
          position={protectPosition}
          close={() => setProtectPosition(null)}
        />
      )}
      {selectedOrder && (
        <Modal
          title="委托详情"
          close={() => {
            setSelectedOrder(null);
            dismissLinkedOrder?.();
          }}
        >
          {selectedOrder.status === "unknown" && (
            <p className="trading-error">
              报单或撤单结果尚未确认。请核对柜台委托与成交记录，确认前不要重复提交。
            </p>
          )}
          <dl className="trading-definition">
            <div>
              <dt>委托号</dt>
              <dd>{selectedOrder.id}</dd>
            </div>
            <div>
              <dt>合约</dt>
              <dd>{selectedOrder.symbol}</dd>
            </div>
            <div>
              <dt>委托 / 成交</dt>
              <dd>
                {selectedOrder.volume} / {selectedOrder.filled} 手
              </dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{orderStatuses[selectedOrder.status]}</dd>
            </div>
            <div>
              <dt>回报</dt>
              <dd>{selectedOrder.message}</dd>
            </div>
          </dl>
        </Modal>
      )}
      {statement && (
        <Modal
          title={`${statement.date} 结算单`}
          close={() => setStatement(null)}
        >
          <pre className="trading-statement">{statement.text}</pre>
        </Modal>
      )}
    </section>
  );
}
