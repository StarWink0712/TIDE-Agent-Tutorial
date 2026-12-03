import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import { formatPrice, formatChange } from "../../../shared/lib/format.js";
import { useMarketData } from "../api/MarketDataContext";
import SettlementHistory from "./SettlementHistory.jsx";
import MemberRanking from "./MemberRanking.jsx";
import TradingCalendar from "./TradingCalendar.jsx";
import { useFuturesSource } from "../api/FuturesDataContext";
import { statusTime } from "../../../shared/ui/DataState.jsx";
import DataState from "../../../shared/ui/DataState.jsx";
import { useTickResource } from "../api/TickResource";

function ContinuousNotice({ contract, openContract, subject }) {
  return (
    <div className="continuous-notice">
      <Icon name="info" size={24} />
      <h3>主连没有独立的{subject}</h3>
      <p>
        当前对应合约 <strong>{contract.underlyingId}</strong>
      </p>
      <button
        className="button secondary"
        onClick={() => openContract(contract.underlyingId)}
      >
        查看对应合约
        <Icon name="chevron" size={13} />
      </button>
    </div>
  );
}

export function OrderBook({ contract, openContract, close }) {
  const dataSource = useMarketData();
  const [depth, setDepth] = useState(5);
  const book = dataSource.getOrderBook(contract);
  const asks = book.asks.slice(0, depth).reverse();
  const bids = book.bids.slice(0, depth);
  const maxVolume = Math.max(
    1,
    ...[...book.asks, ...book.bids].map((level) => level.volume),
  );
  const number = (price) => formatPrice(price, contract.decimals);
  const spread =
    book.asks.length && book.bids.length
      ? book.asks[0].price - book.bids[0].price
      : Number.NaN;
  const levelRow = (level, side) => (
    <div className={`depth-row ${side}`} key={`${side}-${level.level}`}>
      <span
        className="depth-bar"
        style={{ width: `${(level.volume / maxVolume) * 72}%` }}
      />
      <span>
        {side === "ask" ? "卖" : "买"}
        {level.level}
      </span>
      <strong>{number(level.price)}</strong>
      <span>{level.volume}</span>
    </div>
  );
  return (
    <section className="orderbook-panel panel" aria-label="盘口快照">
      <div className="orderbook-header">
        <h2>盘口快照</h2>
        <span>买卖深度</span>
        {close && (
          <button
            className="icon-button"
            aria-label="隐藏盘口"
            title="隐藏盘口"
            onClick={close}
          >
            <Icon name="close" size={15} />
          </button>
        )}
      </div>
      {contract.kind === "continuous" ? (
        <ContinuousNotice
          contract={contract}
          openContract={openContract}
          subject="盘口"
        />
      ) : (
        <>
          <div className="depth-toolbar">
            <span>
              <span className="status-dot" />
              {contract.tradingStatus}
            </span>
            <div>
              {[1, 5].map((count) => (
                <button
                  key={count}
                  aria-pressed={depth === count}
                  className={depth === count ? "active" : ""}
                  onClick={() => setDepth(count)}
                >
                  {count} 档
                </button>
              ))}
            </div>
          </div>
          <div className="depth-columns">
            <span>档位</span>
            <span>价格</span>
            <span>手数</span>
          </div>
          {asks.map((level) => levelRow(level, "ask"))}
          <div className="depth-spread">
            <span>买卖价差</span>
            <strong>
              {number(spread)}
              <small>{formatPrice(spread / contract.tick)} Tick</small>
            </strong>
          </div>
          {bids.map((level) => levelRow(level, "bid"))}
          <div className="orderbook-summary">
            <div>
              <span>涨停价</span>
              <strong className="up">{number(contract.upperLimit)}</strong>
            </div>
            <div>
              <span>跌停价</span>
              <strong className="down">{number(contract.lowerLimit)}</strong>
            </div>
            <div>
              <span>昨结算</span>
              <strong>{number(contract.previousSettlement)}</strong>
            </div>
            <div>
              <span>日增仓</span>
              <strong>
                {contract.positionChange > 0 ? "+" : ""}
                {formatPrice(contract.positionChange)}
              </strong>
            </div>
          </div>
        </>
      )}
      <div className="orderbook-foot">
        <Icon name="clock" size={12} />
        <span>
          {dataSource.quoteUpdatedAt
            ? statusTime(dataSource.quoteUpdatedAt(contract.id))
            : "11 / 30 14:55:00"}
        </span>
      </div>
    </section>
  );
}

export default function ContractDetails({ contract, openContract }) {
  const futuresSource = useFuturesSource();
  const dataSource = useMarketData();
  const marketContracts = dataSource.contracts;
  const [tab, setTab] = useState("Tick 明细");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tickCount, setTickCount] = useState(20);
  const tickResource = useTickResource(
    dataSource,
    contract,
    tab === "Tick 明细",
  );
  const ticks = (tickResource.packet?.data || []).slice(0, tickCount);
  const sessions = dataSource.getTradingSessions(contract);
  const related = marketContracts.filter(
    (item) => item.productKey === contract.productKey,
  );
  const specs = [
    ["合约代码", contract.id],
    [
      "合约类别",
      { continuous: "主力连续", index: "指数", future: "月份合约" }[
        contract.kind
      ],
    ],
    ["交易所", contract.exchange],
    ["品种分类", contract.group],
    ["交易单位", contract.multiplier],
    [
      "最小变动价位",
      `${formatPrice(contract.tick, contract.decimals)} ${contract.unit}`,
    ],
    ["报价单位", contract.unit || "—"],
    [
      "到期日",
      contract.expiryDate ||
        (contract.kind === "future" ? "—" : "无独立到期日"),
    ],
    ["交易状态", contract.tradingStatus],
    ["当前对应合约", contract.underlyingId || contract.id],
  ];
  return (
    <section className="details-panel contract-information panel">
      <div className="detail-tabs">
        <div>
          {[
            "Tick 明细",
            "合约资料",
            "交易时段",
            "同品种合约",
            "结算价",
            "会员排名",
          ].map((item) => (
            <button
              key={item}
              aria-pressed={tab === item}
              className={tab === item ? "active" : ""}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <span className="detail-hint">{contract.code}</span>
      </div>
      {tab === "Tick 明细" &&
        (contract.kind === "continuous" ? (
          <ContinuousNotice
            contract={contract}
            openContract={openContract}
            subject="Tick 行情"
          />
        ) : (
          <>
            <div className="tick-tools">
              <span>
                Tick 快照 · 非逐笔成交
                <span className="footer-separator">/</span>最新在前
              </span>
              <label>
                显示
                <select
                  aria-label="Tick 显示条数"
                  value={tickCount}
                  onChange={(event) => setTickCount(Number(event.target.value))}
                >
                  <option value={20}>20 条</option>
                  <option value={50}>50 条</option>
                </select>
              </label>
            </div>
            <DataState
              resource={tickResource}
              title="Tick 明细"
              empty={!ticks.length}
              emptyMessage="暂无 Tick 明细"
            >
              <div className="tick-table-scroll">
                <table className="tick-table">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>最新价</th>
                      <th>现量（推算）</th>
                      <th>持仓变化</th>
                      <th>累计成交量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ticks.map((tick) => (
                      <tr key={tick.id || tick.time}>
                        <td title={tick.sourceTime}>{tick.time}</td>
                        <td
                          className={
                            tick.price >= contract.previousSettlement
                              ? "up"
                              : "down"
                          }
                        >
                          {formatPrice(tick.price, contract.decimals)}
                        </td>
                        <td>{formatPrice(tick.volumeDelta)}</td>
                        <td>
                          {tick.positionChange > 0 ? "+" : ""}
                          {formatPrice(tick.positionChange)}
                        </td>
                        <td>{formatPrice(tick.cumulativeVolume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataState>
            <p className="detail-note">
              现量按连续快照差分；跨日、断档和重置留空。
            </p>
          </>
        ))}
      {tab === "合约资料" && (
        <>
          <dl className="expanded-specs">
            {specs.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {tab === "交易时段" && (
        <div className="session-panel">
          <div className="session-caption">
            <span>
              交易日 <strong>{futuresSource?.tradingDay || "—"}</strong>
            </span>
            <span className="session-status">{contract.tradingStatus}</span>
            <button
              className="button secondary"
              onClick={() => setCalendarOpen(true)}
            >
              交易日历
            </button>
          </div>
          <div className="session-cards">
            {sessions.map((session) => (
              <div
                key={session.label}
                className={`session-card ${session.current ? "current" : ""}`}
              >
                <span>
                  {session.label}
                  {session.current && <small>快照所在时段</small>}
                </span>
                <strong>{session.time}</strong>
                <i />
              </div>
            ))}
            {!sessions.length && <p>暂无交易时段资料</p>}
          </div>
        </div>
      )}
      {tab === "同品种合约" && (
        <div className="related-contracts">
          {related.map((item) => (
            <button
              key={item.id}
              className={item.id === contract.id ? "current" : ""}
              onClick={() => openContract(item.id)}
            >
              <div>
                <strong>{item.name}</strong>
                <small>{item.code}</small>
              </div>
              <span className="instrument-kind-tag">
                {item.kind === "continuous"
                  ? "主连"
                  : item.isMain
                    ? "主力"
                    : "月份"}
              </span>
              <strong>{formatPrice(item.price, item.decimals)}</strong>
              <span className={item.change > 0 ? "up" : "down"}>
                {formatChange(item.change)}
              </span>
              <Icon name="chevron" size={13} />
            </button>
          ))}
        </div>
      )}
      {(tab === "结算价" || tab === "会员排名") &&
        (contract.kind === "continuous" ? (
          <ContinuousNotice
            contract={contract}
            openContract={openContract}
            subject={tab}
          />
        ) : tab === "结算价" ? (
          <SettlementHistory key={contract.id} contract={contract} />
        ) : (
          <MemberRanking key={contract.id} contract={contract} />
        ))}
      {calendarOpen && (
        <TradingCalendar
          key={contract.id}
          contract={contract}
          close={() => setCalendarOpen(false)}
        />
      )}
    </section>
  );
}
