import { useState } from "react";
import { useTrading } from "../model/TradingContext";
import { conditionLabels, conditionEditable } from "../model/conditions";
import { offsetLabels } from "../model/trading";
import ConditionEditor from "./ConditionEditor.jsx";

export default function ConditionalOrders({ openOrder }) {
  const {
    workspace,
    activeAccount,
    accountResource,
    pauseCondition,
    snapshotReady,
  } = useTrading();
  const [editor, setEditor] = useState(null);
  const rules = (workspace.conditions || []).filter(
    (rule) => rule.accountId === activeAccount.id,
  );
  const canEdit =
    activeAccount.mode === "preview" && !workspace.readOnly && snapshotReady;
  return (
    <>
      <div className="trading-record-toolbar">
        <span>{rules.length} 条条件</span>
        <button
          className="button secondary"
          disabled={!canEdit}
          onClick={() => setEditor({ rule: null })}
        >
          新建条件单
        </button>
      </div>
      {rules.length ? (
        <table className="trading-table">
          <thead>
            <tr>
              <th>名称 / 合约</th>
              <th>触发条件</th>
              <th>限价委托</th>
              <th>截止时间</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={rule.id}>
                <td>
                  {rule.name}
                  <small>{rule.draft.symbol}</small>
                </td>
                <td>
                  {rule.triggers.map((item, i) => (
                    <div key={i}>
                      {item.label} {item.operator === "gte" ? "≥" : "≤"}{" "}
                      {item.price}
                    </div>
                  ))}
                </td>
                <td>
                  {rule.draft.direction === "BUY" ? "买" : "卖"} /{" "}
                  {offsetLabels[rule.draft.offset]} {rule.draft.volume} 手
                  <small>限价 {rule.draft.price}</small>
                </td>
                <td>
                  {new Date(rule.expiresAt).toLocaleString("zh-CN", {
                    timeZone: "Asia/Shanghai",
                    hour12: false,
                  })}
                </td>
                <td>
                  {conditionLabels[rule.status]}
                  {rule.triggeredAt && (
                    <small>触发价 {rule.triggerPrice}</small>
                  )}
                  <small>{rule.message}</small>
                </td>
                <td>
                  <div className="trading-actions">
                    {["pending", "monitoring"].includes(rule.status) && (
                      <button
                        className="text-button"
                        onClick={() => pauseCondition(rule.id)}
                      >
                        暂停
                      </button>
                    )}
                    {conditionEditable(rule) && (
                      <button
                        className="text-button"
                        disabled={!canEdit}
                        onClick={() => setEditor({ rule })}
                      >
                        {rule.status === "paused" ? "编辑 / 恢复" : "编辑"}
                      </button>
                    )}
                    {rule.orderId && (
                      <button
                        className="text-button"
                        onClick={() => openOrder(rule.orderId)}
                      >
                        查看委托
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="trading-empty">暂无条件单</div>
      )}
      {editor && (
        <ConditionEditor
          rule={editor.rule}
          position={accountResource.packet?.data.positions.find(
            (item) => item.id === editor.rule?.positionId,
          )}
          close={() => setEditor(null)}
        />
      )}
    </>
  );
}
