import { useState } from "react";
import Icon from "../../shared/ui/Icon.jsx";
import { useTrading } from "./model/TradingContext";
import AccountBar from "./components/AccountBar.jsx";
import FundsSummary from "./components/FundsSummary.jsx";
import TradingRecords from "./components/TradingRecords.jsx";
import OrderTicket from "./components/OrderTicket.jsx";
import DataState from "../../shared/ui/DataState.jsx";

export default function TradingPage({
  contract,
  contracts,
  selectContract,
  book,
  chart,
  closePosition,
  openClose,
  manageAccounts,
  researchPanel,
  linkedOrderId,
  dismissLinkedOrder,
}) {
  const { activeAccount, accountResource } = useTrading();
  const [researchOpen, setResearchOpen] = useState(false);
  const funds = accountResource.packet?.data.funds;
  return (
    <main className="trading-page">
      <h1 className="visually-hidden">交易</h1>
      <AccountBar
        manage={manageAccounts}
        extra={
          <button
            className={`button secondary trading-assistant-toggle ${researchOpen ? "selected" : ""}`}
            aria-pressed={researchOpen}
            onClick={() => setResearchOpen(!researchOpen)}
          >
            <Icon name="agent" size={15} />
            研究助手
          </button>
        }
      />
      <DataState
        resource={accountResource}
        title="账户资金"
        placeholder={<FundsSummary />}
        configure={manageAccounts}
      >
        <FundsSummary funds={funds} />
      </DataState>
      <div className="trading-snapshot-caption">
        {funds
          ? `更新于 ${funds.tradingDay} ${funds.updatedAt}`
          : "尚未获取资金数据"}
      </div>
      <div className="trading-workspace">
        <section className="trading-chart-panel panel">
          <div className="trading-contract-heading">
            <label>
              交易合约
              <select
                aria-label="交易合约"
                value={contract.id}
                onChange={(event) => selectContract(event.target.value)}
              >
                {contracts
                  .filter((item) => item.kind === "future")
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} {item.code} · {item.exchange}
                    </option>
                  ))}
              </select>
            </label>
            <span
              className={`trading-contract-price ${contract.change > 0 ? "up" : contract.change < 0 ? "down" : ""}`}
            >
              <strong>
                {contract.price.toLocaleString("en-US", {
                  minimumFractionDigits: contract.decimals,
                })}
              </strong>
              <span
                className={`quote-change-pill ${contract.change > 0 ? "up" : contract.change < 0 ? "down" : ""}`}
              >
                {contract.change > 0 ? "+" : ""}
                {contract.change.toFixed(2)}%
              </span>
            </span>
          </div>
          {chart}
        </section>
        <OrderTicket
          key={`${activeAccount.id}:${contract.id}:${closePosition?.id || "open"}`}
          contract={contract}
          book={book}
          closePosition={closePosition}
        />
      </div>
      <TradingRecords
        key={`${activeAccount.id}:${linkedOrderId || ""}`}
        initialTab={linkedOrderId ? "orders" : "positions"}
        linkedOrderId={linkedOrderId}
        dismissLinkedOrder={dismissLinkedOrder}
        openClose={openClose}
      />
      {researchOpen && (
        <section className="trading-research-drawer" aria-label="交易研究助手">
          {researchPanel(() => setResearchOpen(false))}
        </section>
      )}
    </main>
  );
}
