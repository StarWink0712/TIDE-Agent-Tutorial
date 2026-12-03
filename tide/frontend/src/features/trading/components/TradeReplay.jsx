import { useMemo, useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import DataState from "../../../shared/ui/DataState.jsx";
import { useReadResource } from "../../../shared/lib/readResource";
import { useReview } from "../model/ReviewContext";
import { offsetLabels, orderStatuses } from "../model/trading";

export default function TradeReplay({ trade, order, renderChart, close }) {
  const { source, notes, saveNote } = useReview();
  const [note, setNote] = useState(notes[trade.accountId]?.[trade.id] || "");
  const [saved, setSaved] = useState(false);
  const loader = useMemo(
    () => (source ? (signal) => source.candles(trade, signal) : undefined),
    [source, trade],
  );
  const resource = useReadResource(null, loader);
  return (
    <Modal title="成交复盘" close={close} className="trading-replay-modal">
      <div className="trading-replay-layout">
        <section>
          <h3>
            {trade.contract.name} · {trade.symbol}
          </h3>
          <p className="trading-caption">
            {trade.time.replace("T", " ").slice(0, 19)} · 交易日{" "}
            {trade.tradingDay}
          </p>
          <DataState
            resource={resource}
            title="复盘历史行情"
            empty={resource.packet?.data.length === 0}
            emptyMessage="该成交时间没有历史行情。"
          >
            {resource.packet && renderChart(trade, resource.packet.data)}
          </DataState>
        </section>
        <aside>
          <dl className="trading-definition">
            <div>
              <dt>成交号</dt>
              <dd>{trade.id}</dd>
            </div>
            <div>
              <dt>买卖 / 开平</dt>
              <dd>
                {trade.direction === "BUY" ? "买入" : "卖出"} /{" "}
                {offsetLabels[trade.offset]}
              </dd>
            </div>
            <div>
              <dt>价格 / 手数</dt>
              <dd>
                {trade.price} / {trade.volume} 手
              </dd>
            </div>
            <div>
              <dt>关联委托</dt>
              <dd>{trade.orderId}</dd>
            </div>
            <div>
              <dt>委托状态</dt>
              <dd>{order ? orderStatuses[order.status] : "未取得委托记录"}</dd>
            </div>
            <div>
              <dt>手续费</dt>
              <dd>{trade.commission?.toFixed(2) ?? "未提供"}</dd>
            </div>
          </dl>
          <form
            className="trading-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveNote(trade.accountId, trade.id, note);
              setSaved(true);
            }}
          >
            <label>
              复盘备注
              <textarea
                rows={5}
                maxLength={4000}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setSaved(false);
                }}
                placeholder="记录入场依据、执行偏差与改进"
              />
            </label>
            <button className="button primary">保存备注</button>
            {saved && (
              <p role="status" className="trading-caption">
                备注已保存
              </p>
            )}
          </form>
        </aside>
      </div>
    </Modal>
  );
}
