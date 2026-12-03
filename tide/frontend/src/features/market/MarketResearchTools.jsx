import { useState } from "react";
import { useMarketData, useMarketResource } from "./api/MarketDataContext";
import { useNavigate } from "react-router-dom";
import DataState from "../../shared/ui/DataState.jsx";
import { useMarketWorkspace } from "./model/MarketWorkspaceContext";
import NaturalLanguageFilter from "./components/NaturalLanguageFilter.jsx";
import WatchlistDigest from "./components/WatchlistDigest.jsx";
import ContractComparison from "./components/ContractComparison.jsx";
import Icon from "../../shared/ui/Icon.jsx";
import ComparisonPresets from "./components/ComparisonPresets.jsx";
import SpreadResearch from "./components/SpreadResearch.jsx";
import TermStructure from "./components/TermStructure.jsx";
import { allResearchTasks, researchTaskGroups } from "./model/researchTasks";
import { tqsdkResearchTasks } from "./model/tqsdkResearchTasks";
import TqSdkResearchForm from "./components/TqSdkResearchForm";

export default function MarketResearchTools({
  task,
  selectTask,
  showQuotes,
  openRangeResearch,
  skillReady,
  prepareSkillResearch,
}) {
  const data = useMarketData();
  const resource = useMarketResource();
  // Quote subscription freshness does not describe independent research queries.
  const catalogResource = {
    ...resource,
    packet: resource.packet && {
      data: resource.packet.data.contracts,
      updatedAt: null,
    },
  };
  const navigate = useNavigate();
  const market = useMarketWorkspace();
  const [query, setQuery] = useState("");
  const [toolQuery, setToolQuery] = useState("");
  const selected = allResearchTasks.find((item) => item.id === task);
  const sdkTask = tqsdkResearchTasks.find((item) => item.id === task);
  const matchingTasks = allResearchTasks.filter((item) =>
    `${item.title} ${item.description}`
      .toLowerCase()
      .includes(toolQuery.trim().toLowerCase()),
  );
  const compared = market.comparisonIds
    .map((id) => data.contracts.find((item) => item.id === id))
    .filter(Boolean);
  const keyword = query.trim().toLowerCase();
  const choices = data.contracts.filter((item) =>
    `${item.name} ${item.code}`.toLowerCase().includes(keyword),
  );
  return (
    <section className="market-research-tools" aria-label="行情研究工具">
      <nav className="market-task-nav panel" aria-label="研究任务">
        <label className="search-field">
          <Icon name="search" size={14} />
          <input
            aria-label="搜索研究工具"
            placeholder="搜索工具"
            value={toolQuery}
            onChange={(event) => setToolQuery(event.target.value)}
          />
        </label>
        <div className="market-task-groups">
          {researchTaskGroups.map((group) => {
            const items = matchingTasks.filter((item) => item.group === group);
            return (
              items.length > 0 && (
                <section key={group} aria-label={group}>
                  <h3>
                    {group}
                    <span>{items.length}</span>
                  </h3>
                  {items.map((item) => (
                    <button
                      key={item.id}
                      title={item.description}
                      aria-pressed={task === item.id}
                      onClick={() => selectTask(item.id)}
                    >
                      <Icon name={item.icon} size={16} />
                      <span>
                        <strong>{item.title}</strong>
                      </span>
                    </button>
                  ))}
                </section>
              )
            );
          })}
          {!matchingTasks.length && <p>没有匹配的工具</p>}
        </div>
      </nav>
      <div className="market-task-content panel">
        <header className="market-task-heading">
          <div>
            <h2>{selected.title}</h2>
            <p>{selected.description}</p>
          </div>
          <button className="text-button" onClick={showQuotes}>
            返回工作台
            <Icon name="arrow" size={14} />
          </button>
        </header>
        {sdkTask ? (
          <TqSdkResearchForm
            key={sdkTask.id}
            task={sdkTask}
            skillReady={skillReady}
            prepare={prepareSkillResearch}
          />
        ) : (
          <DataState
            resource={catalogResource}
            title="合约目录"
            empty={!data.contracts.length}
            configure={() => navigate("/settings?section=data")}
          >
            {task === "filter" && (
              <NaturalLanguageFilter
                groups={data.groups}
                exchanges={data.exchanges}
                setFilters={market.setFilters}
                onApplied={showQuotes}
              />
            )}
            {task === "digest" && (
              <WatchlistDigest openRangeResearch={openRangeResearch} />
            )}
            {task === "spread" && (
              <SpreadResearch openRangeResearch={openRangeResearch} />
            )}
            {task === "term" && <TermStructure />}
            {task === "compare" && (
              <>
                <div className="market-comparison-picker">
                  {compared.length < 2 && <ComparisonPresets />}
                  <label className="search-field">
                    <Icon name="search" size={15} />
                    <input
                      aria-label="搜索对比合约"
                      placeholder="搜索合约名称 / 代码"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <div
                    className="market-comparison-choices"
                    aria-label="选择对比合约"
                  >
                    {choices.map((contract) => (
                      <label key={contract.id}>
                        <input
                          type="checkbox"
                          checked={market.comparisonIds.includes(contract.id)}
                          disabled={
                            compared.length >= 4 &&
                            !market.comparisonIds.includes(contract.id)
                          }
                          onChange={() => market.toggleComparison(contract.id)}
                          aria-label={`对比 ${contract.name} ${contract.code}`}
                        />
                        {contract.name}
                        <small>{contract.code}</small>
                      </label>
                    ))}
                    {!choices.length && (
                      <p>没有匹配的合约，试试其他名称或代码。</p>
                    )}
                  </div>
                  <div className="market-comparison-selection">
                    <span>已选 {compared.length} / 4</span>
                    {compared.map((contract) => (
                      <button
                        className="natural-condition-chip"
                        key={contract.id}
                        onClick={() => market.toggleComparison(contract.id)}
                        aria-label={`移除对比 ${contract.code}`}
                      >
                        {contract.name} {contract.code}
                        <Icon name="close" size={12} />
                      </button>
                    ))}
                  </div>
                </div>
                {compared.length >= 2 ? (
                  <ContractComparison
                    key={market.comparisonIds.join(",")}
                    contracts={compared}
                    dataSource={data}
                    openRangeResearch={openRangeResearch}
                  />
                ) : (
                  <p className="intelligence-caption">
                    至少选择 2 个合约。这里的选择与工作台同步。
                  </p>
                )}
              </>
            )}
          </DataState>
        )}
      </div>
    </section>
  );
}
