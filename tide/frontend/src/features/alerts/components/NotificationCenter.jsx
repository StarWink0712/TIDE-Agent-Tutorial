import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import { statusTime } from "../../../shared/ui/DataState.jsx";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";
import { useAlerts } from "../model/AlertsContext";
import { conditionLabel, ruleStatusLabels } from "../model/rules";
import AlertEditor from "./AlertEditor.jsx";
import "../styles.css";

const categories = {
  all: "全部",
  market: "行情提醒",
  trade: "交易事件",
  assistant: "助手任务",
};
function MessageList({ openTarget }) {
  const { notifications, markRead, create } = useAlerts();
  const [category, setCategory] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [error, setError] = useState("");
  const messages = notifications
    .filter(
      (item) =>
        (category === "all" || item.category === category) &&
        (!unreadOnly || !item.read),
    )
    .toSorted((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  return (
    <>
      <div className="alerts-category-tabs" aria-label="通知分类">
        {Object.entries(categories).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={category === key}
            onClick={() => {
              setCategory(key);
              setError("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="alerts-list-toolbar">
        <label className="alerts-checkbox">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(event) => {
              setUnreadOnly(event.target.checked);
              setError("");
            }}
          />
          只看未读
        </label>
        <span>{messages.length} 条消息</span>
      </div>
      {error && (
        <p className="alerts-error" role="alert">
          {error}
        </p>
      )}
      <div className="alerts-messages" aria-label="通知消息列表">
        {messages.map((message) => (
          <article
            className={`alerts-message ${message.read ? "" : "unread"}`}
            key={message.eventId}
          >
            <div className={`alerts-message-icon ${message.category}`}>
              <Icon
                name={
                  message.category === "market"
                    ? "bell"
                    : message.category === "trade"
                      ? "trade"
                      : "agent"
                }
                size={18}
              />
            </div>
            <div className="alerts-message-content">
              <div className="alerts-message-meta">
                <span>{categories[message.category]}</span>
                <time>{statusTime(message.occurredAt)}</time>
                {!message.read && <i aria-label="未读" />}
              </div>
              <h3>{message.title}</h3>
              <p>{message.summary}</p>
              {message.trigger && (
                <div className="alerts-trigger-values">
                  <span>
                    触发价{" "}
                    <b>
                      {message.trigger.price.toLocaleString("en-US", {
                        maximumFractionDigits: 8,
                      })}
                    </b>
                  </span>
                  <span>
                    条件 {conditionLabel(message.trigger.operator)}{" "}
                    {message.trigger.threshold}
                  </span>
                </div>
              )}
              <div className="alerts-message-actions">
                <button
                  className="text-button"
                  onClick={() => {
                    const issue = openTarget(message.target);
                    if (issue) setError(issue);
                    else {
                      markRead(message.eventId);
                      setError("");
                    }
                  }}
                >
                  查看来源
                  <Icon name="arrow" size={12} />
                </button>
                {!message.read && (
                  <button
                    className="text-button"
                    onClick={() => markRead(message.eventId)}
                  >
                    标记已读
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
        {!messages.length && (
          <div className="alerts-empty">
            <Icon name="bell" size={30} />
            <h3>{notifications.length ? "没有符合条件的消息" : "暂无通知"}</h3>
            <p>
              {notifications.length
                ? "切换分类或取消未读筛选。"
                : "为关注的合约设置价格提醒。"}
            </p>
            {!notifications.length && (
              <button className="button secondary" onClick={() => create()}>
                添加提醒
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
function RuleList() {
  const {
    rules,
    contracts,
    status,
    setEditor,
    setEnabled,
    remove,
    create,
    backgroundMonitoring,
  } = useAlerts();
  const storage = useLocalConfig();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [removing, setRemoving] = useState(null);
  const [error, setError] = useState("");
  const visible = rules.filter(
    (rule) =>
      `${rule.name} ${rule.symbol} ${contracts.find((item) => item.id === rule.symbol)?.name || ""}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()) &&
      (filter === "all" || status(rule) === filter),
  );
  return (
    <>
      <div className="alerts-rule-filters">
        <label className="search-field">
          <Icon name="search" size={15} />
          <input
            aria-label="搜索提醒规则"
            placeholder="搜索名称 / 合约"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="提醒状态筛选"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">全部状态</option>
          {Object.entries(ruleStatusLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="alerts-list-toolbar">
        <span>{visible.length} 条规则</span>
        <span>最新价 · 单次触发</span>
      </div>
      {(error || storage.error) && (
        <p className="alerts-error" role="alert">
          {storage.error || error}
        </p>
      )}
      <div className="alerts-rules" aria-label="提醒规则列表">
        {visible.map((rule) => {
          const state = status(rule);
          const contract = contracts.find((item) => item.id === rule.symbol);
          return (
            <article className="alerts-rule" key={rule.id}>
              <div className="alerts-rule-heading">
                <h3>{rule.name}</h3>
                <span className={`alerts-state ${state}`}>
                  <i />
                  {ruleStatusLabels[state]}
                </span>
              </div>
              <div className="alerts-rule-condition">
                <span>
                  {contract?.name || "合约"}{" "}
                  <b>{contract?.code || rule.symbol}</b>
                </span>
                <strong>
                  {rule.operator === "gte" ? "≥" : "≤"} {rule.threshold}
                </strong>
              </div>
              <p className="alerts-rule-deadline">
                截止 {statusTime(rule.expiresAt)}
              </p>
              <div className="alerts-rule-actions">
                <label className="alerts-checkbox">
                  <input
                    aria-label={`启用提醒 ${rule.name}`}
                    type="checkbox"
                    checked={rule.enabled && state !== "triggered"}
                    disabled={
                      storage.blocked ||
                      (!rule.enabled &&
                        (state === "expired" || state === "unavailable"))
                    }
                    onChange={async (event) =>
                      setError(await setEnabled(rule, event.target.checked))
                    }
                  />
                  启用
                </label>
                <div>
                  <button
                    className="text-button"
                    onClick={() => setEditor({ rule })}
                  >
                    编辑
                  </button>
                  <button
                    className="text-button"
                    onClick={() => setEditor({ rule, copy: true })}
                  >
                    复制
                  </button>
                  <button
                    className="text-button"
                    onClick={() => setRemoving(rule)}
                  >
                    删除
                  </button>
                </div>
              </div>
            </article>
          );
        })}
        {!visible.length && (
          <div className="alerts-empty">
            <Icon name="sliders" size={30} />
            <h3>{rules.length ? "没有符合条件的规则" : "还没有提醒规则"}</h3>
            <p>
              {rules.length
                ? "调整搜索或状态筛选。"
                : "选择合约和价格，设定关注条件。"}
            </p>
            <button className="button secondary" onClick={() => create()}>
              添加提醒
            </button>
          </div>
        )}
      </div>
      <footer className="alerts-monitor-footer">
        <Icon name="info" size={15} />
        <span>
          {backgroundMonitoring
            ? "关闭 TIDE 服务后停止监控"
            : "页面关闭后停止接收通知"}
        </span>
      </footer>
      {removing && (
        <Modal title="删除提醒规则" close={() => setRemoving(null)}>
          <p className="modal-description">
            删除「{removing.name}」？已有通知会保留。
          </p>
          {storage.error && (
            <p className="alerts-error" role="alert">
              {storage.error}
            </p>
          )}
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setRemoving(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={async () => {
                if (await remove(removing.id)) setRemoving(null);
              }}
            >
              确认删除提醒
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export default function NotificationCenter({ openTarget }) {
  const {
    unread,
    rules,
    drawerTab,
    setDrawerTab,
    editor,
    markRead,
    create,
    notificationError,
  } = useAlerts();
  return (
    <>
      <button
        className="alerts-bell icon-button"
        aria-label={`通知中心${unread ? `，${unread} 条未读` : ""}`}
        title="通知中心"
        onClick={() => setDrawerTab("messages")}
      >
        <Icon name="bell" size={19} />
        {unread > 0 && <span>{unread > 99 ? "99+" : unread}</span>}
      </button>
      {drawerTab && (
        <Modal
          title="通知中心"
          eyebrow="NOTIFICATIONS"
          className="alerts-drawer"
          closeLabel="关闭通知中心"
          close={() => setDrawerTab(null)}
        >
          <div
            className="alerts-drawer-tabs"
            role="tablist"
            aria-label="通知中心分页"
          >
            <button
              role="tab"
              aria-selected={drawerTab === "messages"}
              onClick={() => setDrawerTab("messages")}
            >
              消息{unread > 0 && <span>{unread}</span>}
            </button>
            <button
              role="tab"
              aria-selected={drawerTab === "rules"}
              onClick={() => setDrawerTab("rules")}
            >
              提醒规则<span>{rules.length}</span>
            </button>
            <div>
              {drawerTab === "messages" ? (
                <button
                  className="text-button"
                  disabled={!unread}
                  onClick={() => markRead()}
                >
                  全部已读
                </button>
              ) : (
                <button className="button primary" onClick={() => create()}>
                  <Icon name="plus" size={14} />
                  添加提醒
                </button>
              )}
            </div>
          </div>
          <div
            role="tabpanel"
            aria-label={drawerTab === "messages" ? "消息" : "提醒规则"}
          >
            {notificationError && (
              <p className="alerts-error" role="alert">
                {notificationError}
              </p>
            )}
            {drawerTab === "messages" ? (
              <MessageList openTarget={openTarget} />
            ) : (
              <RuleList />
            )}
          </div>
        </Modal>
      )}
      {editor && (
        <AlertEditor
          key={`${editor.rule?.id || editor.contract?.id || "new"}:${!!editor.copy}`}
        />
      )}
    </>
  );
}
