import { useState } from "react";
import ChartAnalysis from "../features/charts/ChartAnalysis.jsx";
import { useTrading } from "../features/trading/model/TradingContext";
import { buildAccountMarks } from "../features/trading/model/accountMarks";
import Modal from "../shared/ui/Modal.jsx";
import { offsetLabels, orderStatuses } from "../features/trading/model/trading";

export default function TradingChart(props) {
  const { activeAccount, workspace, accountResource, settings, saveSettings } =
    useTrading();
  const [selected, setSelected] = useState(null);
  const snapshot = accountResource.packet?.data;
  const orders =
    activeAccount.mode === "preview"
      ? workspace.orders
      : snapshot?.orders || [];
  const marks = buildAccountMarks(
    snapshot,
    orders,
    activeAccount.id,
    props.contract.id,
    settings,
  );
  const mark =
    selected?.accountId === activeAccount.id
      ? marks.find(
          (item) => item.id === selected.id && item.kind === selected.kind,
        )
      : null;
  const order =
    mark?.kind === "order"
      ? orders.find(
          (item) => item.id === mark.id && item.accountId === activeAccount.id,
        )
      : null;
  const trade =
    mark?.kind === "trade"
      ? snapshot.trades.find((item) => item.id === mark.id)
      : null;
  return (
    <>
      <div
        className="trading-marker-controls"
        role="group"
        aria-label="账户标记显示"
      >
        账户标记
        {[
          ["positions", "持仓成本"],
          ["orders", "未完成委托"],
          ["trades", "成交点"],
        ].map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={settings.markers[key]}
              onChange={(e) =>
                saveSettings({
                  ...settings,
                  markers: { ...settings.markers, [key]: e.target.checked },
                })
              }
            />
            {label}
          </label>
        ))}
      </div>
      <ChartAnalysis
        {...props}
        accountMarks={marks}
        onOpenMark={(item) =>
          setSelected({ ...item, accountId: activeAccount.id })
        }
      />
      {mark && (
        <Modal title="标记来源" close={() => setSelected(null)}>
          <p className="trading-caption">
            {activeAccount.name} · {props.contract.id}
          </p>
          <dl className="trading-definition">
            <div>
              <dt>记录</dt>
              <dd>{mark.id}</dd>
            </div>
            <div>
              <dt>内容</dt>
              <dd>{mark.label}</dd>
            </div>
            {order && (
              <>
                <div>
                  <dt>开平</dt>
                  <dd>{offsetLabels[order.offset]}</dd>
                </div>
                <div>
                  <dt>状态</dt>
                  <dd>{orderStatuses[order.status]}</dd>
                </div>
                <div>
                  <dt>回报</dt>
                  <dd>{order.message}</dd>
                </div>
              </>
            )}
            {trade && (
              <>
                <div>
                  <dt>成交时间</dt>
                  <dd>{trade.time}</dd>
                </div>
                <div>
                  <dt>关联委托</dt>
                  <dd>{trade.orderId}</dd>
                </div>
              </>
            )}
          </dl>
        </Modal>
      )}
    </>
  );
}
