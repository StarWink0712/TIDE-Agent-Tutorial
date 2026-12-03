import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ConnectionBadge,
  ConnectionCheck,
} from "../settings/components/ConnectionStatus.jsx";
import DataState from "../../shared/ui/DataState.jsx";
import Icon from "../../shared/ui/Icon.jsx";
import Modal from "../../shared/ui/Modal.jsx";
import { useTrading } from "./model/TradingContext";
import { accountModes, maskAccount } from "./model/trading";
import AccountEditor from "./components/AccountEditor.jsx";
import FundsSummary from "./components/FundsSummary.jsx";
import TradingRecords from "./components/TradingRecords.jsx";
import TradingSettings from "./components/TradingSettings.jsx";
import AccountAnalytics from "./components/AccountAnalytics.jsx";

export default function AccountsPage({
  openTrading,
  openClose,
  openDataSettings,
  renderReviewChart,
}) {
  const {
    workspace,
    accountResource,
    activeAccount,
    selectAccount,
    saveAccount,
    removeAccount,
  } = useTrading();
  const [editor, setEditor] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [view, setView] = useState("records");
  const [params, setParams] = useSearchParams();
  const requestedId = params.get("account");
  useEffect(() => {
    if (
      requestedId &&
      requestedId !== activeAccount?.id &&
      workspace.accounts.some((item) => item.id === requestedId)
    )
      selectAccount(requestedId);
  }, [requestedId, activeAccount?.id, workspace.accounts, selectAccount]);
  const select = (id) => {
    setParams({ account: id });
    selectAccount(id);
  };
  const funds = accountResource.packet?.data.funds;
  const isPreview = activeAccount?.mode === "preview";
  return (
    <main className="trading-accounts-page">
      <section className="page-heading">
        <div>
          <div className="eyebrow heading-eyebrow">ACCOUNTS / CONNECTIONS</div>
          <h1>交易账户</h1>
        </div>
        <div className="heading-actions">
          <button className="button secondary" onClick={openDataSettings}>
            <Icon name="plug" size={16} />
            数据服务
          </button>
          <button
            className="button primary"
            onClick={() => setEditor({ account: null })}
          >
            <Icon name="plus" size={16} />
            添加账户
          </button>
        </div>
      </section>
      {activeAccount && (
        <div className="trading-account-toolbar">
          <div
            className="trading-record-tabs trading-account-views"
            role="tablist"
            aria-label="账户视图"
          >
            <button
              role="tab"
              aria-selected={view === "records"}
              onClick={() => setView("records")}
            >
              资金与交易
            </button>
            <button
              role="tab"
              aria-selected={view === "review"}
              onClick={() => setView("review")}
            >
              统计与复盘
            </button>
          </div>
          <div
            className="trading-account-directory"
            aria-label="交易账户列表"
            role="group"
          >
            <label>
              <Icon name="wallet" size={18} />
              当前账户
              <select
                aria-label="切换交易账户"
                value={activeAccount.id}
                onChange={(event) => select(event.target.value)}
              >
                {workspace.accounts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.mode !== "preview" && ` · ${accountModes[item.mode]}`}
                  </option>
                ))}
              </select>
            </label>
            <span className="trading-account-count">
              {workspace.accounts.length} 个账户
            </span>
          </div>
        </div>
      )}
      {activeAccount ? (
        <div className="trading-accounts-layout">
          <section
            className="trading-account-detail panel"
            aria-label="交易账户详情"
          >
            <div className="trading-section-heading">
              <div>
                {!isPreview && (
                  <span
                    className={`trading-badge ${activeAccount.mode === "live" ? "live" : ""}`}
                  >
                    {accountModes[activeAccount.mode]}
                  </span>
                )}
                <h2>{activeAccount.name}</h2>
                <p>
                  {activeAccount.broker && `${activeAccount.broker} · `}
                  {maskAccount(activeAccount.accountNumber)}
                </p>
              </div>
              <div className="trading-actions">
                <TradingSettings />
                {!isPreview && (
                  <>
                    <button
                      className="text-button"
                      onClick={() => setEditor({ account: activeAccount })}
                    >
                      编辑配置
                    </button>
                    <button
                      className="text-button"
                      onClick={() => setRemoving(activeAccount)}
                    >
                      移除
                    </button>
                  </>
                )}
                <button className="button primary" onClick={openTrading}>
                  进入交易
                  <Icon name="chevron" size={14} />
                </button>
              </div>
            </div>
            {view === "review" ? (
              <AccountAnalytics
                key={activeAccount.id}
                renderChart={renderReviewChart}
              />
            ) : (
              <>
                {!isPreview && (
                  <div className="trading-account-connection">
                    <span>
                      <span className="status-dot muted" />
                      <ConnectionBadge id={`account:${activeAccount.id}`} />
                    </span>
                    <span>
                      {activeAccount.channel === "ctp"
                        ? "CTP 直连"
                        : "TqAccount 中继"}
                    </span>
                    <div className="trading-actions">
                      <ConnectionCheck id={`account:${activeAccount.id}`} />
                      <button
                        className="button secondary"
                        onClick={() => setEditor({ account: activeAccount })}
                      >
                        交易登录
                      </button>
                      <button
                        className="text-button"
                        disabled
                        title="当前没有已连接的交易会话"
                      >
                        断开连接
                      </button>
                    </div>
                  </div>
                )}
                <DataState
                  resource={accountResource}
                  title="账户资金"
                  placeholder={<FundsSummary expanded />}
                  configure={() => setEditor({ account: activeAccount })}
                >
                  <FundsSummary expanded funds={funds} />
                </DataState>
                <div className="trading-snapshot-caption">
                  {funds
                    ? `更新于 ${funds.tradingDay} ${funds.updatedAt}`
                    : "尚未获取资金数据"}
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <section className="panel trading-empty-accounts">
          <Icon name="wallet" size={28} />
          <h2>尚未添加交易账户</h2>
          <button
            className="button secondary"
            onClick={() => setEditor({ account: null })}
          >
            添加账户
          </button>
        </section>
      )}
      {activeAccount && view === "records" && (
        <TradingRecords key={activeAccount.id} openClose={openClose} />
      )}
      {editor && (
        <AccountEditor
          account={editor.account}
          accounts={workspace.accounts}
          close={() => setEditor(null)}
          save={(account) => {
            saveAccount(account);
            select(account.id);
            setEditor(null);
          }}
        />
      )}
      {removing && (
        <Modal title="移除账户配置" close={() => setRemoving(null)}>
          <p className="modal-description">移除账户配置「{removing.name}」？</p>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setRemoving(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={() => {
                removeAccount(removing.id);
                setParams({});
                setRemoving(null);
              }}
            >
              确认移除
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
