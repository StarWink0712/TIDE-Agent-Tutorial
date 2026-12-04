import { lazy, Suspense, useEffect, useId, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMarketData, useMarketResource } from "../api/MarketDataContext";
import type { MarketContract } from "../api/types";
import { useCandleResource } from "../../charts/model/CandleResource";
import {
  boardColumns,
  type BoardColumn,
  type WatchboardBody,
} from "../model/watchboard";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import DataState from "../../../shared/ui/DataState";
import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice } from "../../../shared/lib/format.js";

const WatchboardChart = lazy(
  () => import("../../charts/components/WatchboardChart"),
);

function BoardChart({
  contract,
  period,
}: {
  contract: MarketContract;
  period: string;
}) {
  const source = useMarketData();
  const [mode, setMode] = useState<"candles" | "line">("candles");
  const resource = useCandleResource(
    source,
    contract,
    period === "1分钟" ? "分时" : period,
  );
  const candles = resource.packet?.data ?? [];
  return (
    <section className="market-watchboard-chart" aria-label="看板价格走势">
      <header>
        <div>
          <h3>
            {contract.name} <span>{contract.code}</span>
          </h3>
          <div className="market-watchboard-price">
            <strong>{formatPrice(contract.price, contract.decimals)}</strong>
            <span className={contract.change >= 0 ? "up" : "down"}>
              {Number.isFinite(contract.change)
                ? `${contract.change > 0 ? "+" : ""}${contract.change.toFixed(2)}%`
                : "—"}
            </span>
          </div>
        </div>
        <div className="market-watchboard-meta">
          <span>{contract.unit}</span>
          <span>
            持仓量{" "}
            {Number.isFinite(contract.positionValue)
              ? contract.positionValue.toLocaleString("zh-CN")
              : "—"}{" "}
            手
          </span>
          <Link
            to={`/market/${encodeURIComponent(contract.id)}`}
            className="text-button"
          >
            打开看盘
            <Icon name="arrow" size={13} />
          </Link>
        </div>
      </header>
      <div className="market-watchboard-chart-bar">
        <span>
          {period} <small>成交量 · 手</small>
        </span>
        <div role="group" aria-label="看板图表类型">
          <button
            aria-pressed={mode === "candles"}
            onClick={() => setMode("candles")}
          >
            K线
          </button>
          <button
            aria-pressed={mode === "line"}
            onClick={() => setMode("line")}
          >
            走势
          </button>
        </div>
      </div>
      <DataState
        resource={resource}
        title="价格走势"
        empty={!candles.length}
        placeholder={null}
        configure={undefined}
      >
        <Suspense
          fallback={
            <div className="market-watchboard-plot" role="status">
              加载图表…
            </div>
          }
        >
          <WatchboardChart
            name={contract.name}
            period={period}
            decimals={contract.decimals}
            candles={candles.slice(-240)}
            mode={mode}
          />
        </Suspense>
      </DataState>
    </section>
  );
}
export default function Watchboard({
  body,
  contentId,
}: {
  body: WatchboardBody;
  contentId: string;
}) {
  const source = useMarketData();
  const resource = useMarketResource();
  const navigate = useNavigate();
  const { updateConfig } = useMarketWorkspace();
  const owner = useId();
  const [selected, setSelected] = useState(body.symbols[0]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const rows = body.symbols.map((symbol) => {
    const item = source.contracts.find((item) => item.id === symbol);
    const contract =
      item?.kind === "continuous"
        ? source.contracts.find((entry) => entry.id === item.underlyingId)
        : item;
    return { symbol, item, contract };
  });
  const selection = rows.find((row) => row.symbol === selected) ?? rows[0];
  const symbols = [
    ...new Set(rows.flatMap((row) => (row.contract ? [row.contract.id] : []))),
  ];
  const subscriptionKey = symbols.join("\n");
  const observe = source.observeQuotes;
  useEffect(
    () =>
      observe?.(
        `content:${contentId}:${owner}`,
        subscriptionKey ? subscriptionKey.split("\n") : [],
      ),
    [observe, contentId, owner, subscriptionKey],
  );
  const value = (contract: MarketContract, column: BoardColumn) => {
    let number: number | undefined;
    switch (column) {
      case "last":
        number = contract.price;
        break;
      case "bid":
        number = source
          .getOrderBook(contract)
          .bids.find((level) => level.level === 1)?.price;
        break;
      case "ask":
        number = source
          .getOrderBook(contract)
          .asks.find((level) => level.level === 1)?.price;
        break;
      case "change":
        number = contract.change;
        break;
      case "position":
        number = contract.positionValue;
        break;
    }
    if (number === undefined || !Number.isFinite(number)) return "—";
    if (column === "change") return `${number.toFixed(2)}%`;
    const decimals = column === "position" ? 0 : contract.decimals;
    return number.toLocaleString("zh-CN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };
  return (
    <div className="market-watchboard">
      <DataState
        resource={resource}
        title="行情数据"
        empty={!source.contracts.length}
        placeholder={null}
        configure={() => navigate("/settings?section=data")}
      >
        <div className="market-watchboard-table">
          <table>
            <thead>
              <tr>
                <th>合约</th>
                {body.columns.map((column) => (
                  <th key={column}>{boardColumns[column]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ symbol, item, contract }) => (
                <tr
                  key={symbol}
                  className={selection?.symbol === symbol ? "selected" : ""}
                >
                  <th>
                    <button
                      disabled={!contract}
                      aria-pressed={selection?.symbol === symbol}
                      onClick={() => setSelected(symbol)}
                    >
                      <strong>{item?.name ?? symbol}</strong>
                      <small>
                        {item?.kind === "continuous" ? "主力 · " : ""}
                        {contract?.code ?? "暂无对应合约"}
                      </small>
                    </button>
                  </th>
                  {body.columns.map((column) => (
                    <td
                      key={column}
                      className={
                        ["last", "change"].includes(column) && contract
                          ? contract.change > 0
                            ? "up"
                            : contract.change < 0
                              ? "down"
                              : ""
                          : ""
                      }
                    >
                      {contract ? value(contract, column) : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {selection?.contract && (
          <BoardChart
            key={`${selection.contract.id}:${body.period}`}
            contract={selection.contract}
            period={body.period}
          />
        )}
      </DataState>
      <footer>
        <span>
          {rows.length} 个合约 · {body.period}
        </span>
        <button
          className="text-button"
          disabled={saving || !symbols.length}
          onClick={async () => {
            setSaving(true);
            setNotice("");
            try {
              const saved = await updateConfig((current) => ({
                ...current,
                favorites: [...new Set([...current.favorites, ...symbols])],
              }));
              setNotice(saved ? "已加入自选" : "未能保存，请检查工作区状态。");
            } finally {
              setSaving(false);
            }
          }}
        >
          <Icon name="star" size={14} />
          {saving ? "保存中" : "加入自选"}
        </button>
      </footer>
      {notice && (
        <p role="status" className="market-watchboard-notice">
          {notice}
        </p>
      )}
    </div>
  );
}
