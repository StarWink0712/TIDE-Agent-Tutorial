import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Modal from "../shared/ui/Modal.jsx";
import Icon from "../shared/ui/Icon.jsx";
import { formatChange, formatPrice } from "../shared/lib/format.js";
import { useMarketData } from "../features/market/api/MarketDataContext";
import type { MarketContract } from "../features/market/api/types";
import { useMarketWorkspace } from "../features/market/model/MarketWorkspaceContext";
import { allResearchTasks } from "../features/market/model/researchTasks";
import useResearchNavigation from "./useResearchNavigation";

type QuickEntry =
  | {
      id: string;
      kind: "contract";
      contract: MarketContract;
      run(): void;
    }
  | {
      id: string;
      kind: "tool" | "page";
      title: string;
      detail: string;
      icon: string;
      run(): void;
    };

export default function QuickSwitcher({ close }: { close: () => void }) {
  const { contracts } = useMarketData();
  const { lastViewedSymbol, setFocus } = useMarketWorkspace();
  const research = useResearchNavigation();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const keyword = query.trim().toLowerCase();
  const openContract = (id: string) => {
    setFocus(false);
    navigate(`/market/${encodeURIComponent(id)}`);
    close();
  };
  const openTrade = (contract: MarketContract) => {
    navigate(
      `/trade/${encodeURIComponent(contract.underlyingId || contract.id)}`,
    );
    close();
  };
  const analyzeContract = (contract: MarketContract) => {
    research.openResearch(contract);
    close();
  };

  const matchedContracts = (
    keyword
      ? contracts.filter((item) =>
          `${item.name} ${item.code} ${item.id} ${item.exchange} ${item.group}`
            .toLowerCase()
            .includes(keyword),
        )
      : contracts.filter((item) => item.isMain)
  ).slice(0, 8);

  const matchedTools = allResearchTasks
    .filter((item) =>
      !keyword
        ? item.group === "行情与数据"
        : `${item.title} ${item.description} ${item.group}`
            .toLowerCase()
            .includes(keyword),
    )
    .slice(0, 6);

  const pages = [
    { title: "市场总览", detail: "工作台报价与筛选", icon: "grid", to: "/" },
    {
      title: "合约看盘",
      detail: "K 线、盘口与技术指标",
      icon: "chart",
      to: `/market/${encodeURIComponent(lastViewedSymbol)}`,
    },
    {
      title: "交易",
      detail: "委托下单与持仓记录",
      icon: "trade",
      to: "/trade",
    },
    {
      title: "交易账户",
      detail: "账户资金与复盘",
      icon: "wallet",
      to: "/accounts",
    },
    {
      title: "Agent 助手",
      detail: "AI 对话与内容工作区",
      icon: "agent",
      to: "/assistant",
    },
    {
      title: "设置",
      detail: "数据、模型、工具与显示",
      icon: "settings",
      to: "/settings",
    },
  ].filter((item) =>
    !keyword
      ? false
      : `${item.title} ${item.detail}`.toLowerCase().includes(keyword),
  );

  const entries: QuickEntry[] = [
    ...matchedContracts.map((contract) => ({
      id: `contract:${contract.id}`,
      kind: "contract" as const,
      contract,
      run: () => openContract(contract.id),
    })),
    ...matchedTools.map((tool) => ({
      id: `tool:${tool.id}`,
      kind: "tool" as const,
      title: tool.title,
      detail: tool.description,
      icon: tool.icon,
      run: () => {
        navigate(
          tool.id === "watchboard"
            ? "/assistant?create=watchboard"
            : `/assistant?task=${encodeURIComponent(tool.id)}`,
        );
        close();
      },
    })),
    ...pages.map((page) => ({
      id: `page:${page.to}`,
      kind: "page" as const,
      title: page.title,
      detail: page.detail,
      icon: page.icon,
      run: () => {
        setFocus(false);
        navigate(page.to);
        close();
      },
    })),
  ];

  const boundedIndex = entries.length
    ? Math.min(activeIndex, entries.length - 1)
    : 0;

  const contractCount = matchedContracts.length;
  const toolStart = contractCount;
  const pageStart = toolStart + matchedTools.length;

  return (
    <Modal
      title="快速跳转"
      close={close}
      className="quick-switcher-modal"
      closeLabel="关闭快速跳转"
    >
      <label className="search-field quick-switcher-input">
        <Icon name="search" size={16} />
        <input
          ref={inputRef}
          aria-label="搜索合约或研究工具"
          placeholder="输入合约名称、代码、研究工具或页面…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (!entries.length) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((current) => (current + 1) % entries.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex(
                (current) => (current - 1 + entries.length) % entries.length,
              );
            } else if (event.key === "Enter") {
              event.preventDefault();
              entries[boundedIndex]?.run();
            }
          }}
        />
        <kbd>ESC</kbd>
      </label>

      <div
        className="quick-switcher-results"
        role="listbox"
        aria-label="快捷结果"
      >
        {matchedContracts.length > 0 && (
          <section className="quick-switcher-group">
            <h3>{keyword ? "匹配合约" : "主力合约"}</h3>
            {matchedContracts.map((contract, offset) => {
              const active = offset === boundedIndex;
              let dirClass = "";
              if (contract.change > 0) dirClass = "up";
              else if (contract.change < 0) dirClass = "down";
              return (
                <div
                  key={contract.id}
                  className={`quick-switcher-row ${active ? "active" : ""}`}
                  onMouseEnter={() => setActiveIndex(offset)}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className="quick-switcher-main"
                    onClick={() => openContract(contract.id)}
                  >
                    <span className="quick-switcher-symbol">
                      <strong>{contract.name}</strong>
                      <small>{contract.code}</small>
                      <span className="quick-switcher-exchange">
                        {contract.exchange}
                      </span>
                    </span>
                    <span className="quick-switcher-quote">
                      <strong className={dirClass}>
                        {formatPrice(contract.price, contract.decimals)}
                      </strong>
                      <span className={`quote-change-pill ${dirClass}`}>
                        {formatChange(contract.change)}
                      </span>
                    </span>
                  </button>
                  <div className="quick-switcher-inline-actions">
                    <button
                      type="button"
                      className="quick-switcher-chip"
                      aria-label={`快速 AI 分析 ${contract.name} ${contract.code}`}
                      onClick={() => analyzeContract(contract)}
                    >
                      AI
                    </button>
                    <button
                      type="button"
                      className="quick-switcher-chip"
                      aria-label={`快速交易 ${contract.name} ${contract.code}`}
                      onClick={() => openTrade(contract)}
                    >
                      交易
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {matchedTools.length > 0 && (
          <section className="quick-switcher-group">
            <h3>研究工具</h3>
            {matchedTools.map((tool, offset) => {
              const index = toolStart + offset;
              const active = index === boundedIndex;
              return (
                <div
                  key={tool.id}
                  className={`quick-switcher-row ${active ? "active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className="quick-switcher-main"
                    onClick={entries[index].run}
                  >
                    <span className="quick-switcher-tool">
                      <Icon name={tool.icon} size={15} />
                      <strong>{tool.title}</strong>
                      <small>{tool.description}</small>
                    </span>
                    <Icon name="chevron" size={14} />
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {pages.length > 0 && (
          <section className="quick-switcher-group">
            <h3>工作区页面</h3>
            {pages.map((page, offset) => {
              const index = pageStart + offset;
              const active = index === boundedIndex;
              return (
                <div
                  key={page.to}
                  className={`quick-switcher-row ${active ? "active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className="quick-switcher-main"
                    onClick={entries[index].run}
                  >
                    <span className="quick-switcher-tool">
                      <Icon name={page.icon} size={15} />
                      <strong>{page.title}</strong>
                      <small>{page.detail}</small>
                    </span>
                    <Icon name="chevron" size={14} />
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {entries.length === 0 && (
          <p className="quick-switcher-empty">没有匹配的合约或工具</p>
        )}
      </div>
      <footer className="quick-switcher-footer">
        <span>上下键切换 · Enter 进入看盘或工具</span>
        <span>快捷键 ⌘K / Ctrl+K</span>
      </footer>
    </Modal>
  );
}
