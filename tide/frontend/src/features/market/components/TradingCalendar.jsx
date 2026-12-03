import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { useFuturesQuery, useFuturesSource } from "../api/FuturesDataContext";
import { shiftMonth } from "../model/futuresResearch";
import FuturesDataView, { futuresTime } from "./FuturesDataView.jsx";

export default function TradingCalendar({ contract, close }) {
  const source = useFuturesSource();
  const [query, setQuery] = useState({
    kind: "calendar",
    product: contract.productKey,
    month:
      source?.tradingDay.slice(0, 7) ||
      new Date()
        .toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" })
        .slice(0, 7),
  });
  const resource = useFuturesQuery(query);
  const data = resource.packet?.data;
  const [selected, setSelected] = useState(
    source?.queryDate || source?.tradingDay || "",
  );
  const days = data?.kind === "calendar" ? data.days : [];
  const day = days.find((item) => item.day === selected);
  const selectMonth = (month) => {
    setQuery({ ...query, month });
    setSelected("");
  };
  return (
    <Modal title="交易日历" close={close} className="futures-calendar-dialog">
      <p className="futures-subtitle">
        {contract.exchange} / {contract.name} · {query.month}
      </p>
      <div className="futures-controls">
        <button
          className="button secondary"
          onClick={() => selectMonth(shiftMonth(query.month, -1))}
        >
          上月
        </button>
        <label>
          月份
          <input
            type="month"
            aria-label="日历月份"
            value={query.month}
            onChange={(event) => {
              if (/^\d{4}-\d{2}$/.test(event.target.value))
                selectMonth(event.target.value);
            }}
          />
        </label>
        <button
          className="button secondary"
          onClick={() => selectMonth(shiftMonth(query.month, 1))}
        >
          下月
        </button>
      </div>
      <FuturesDataView
        resource={resource}
        title="交易日历"
        empty={!days.length}
      >
        <div className="futures-calendar-layout">
          <div
            className="futures-calendar"
            aria-label={`${query.month} 交易日历`}
          >
            {["一", "二", "三", "四", "五", "六", "日"].map((label) => (
              <span className="futures-weekday" key={label}>
                {label}
              </span>
            ))}
            {days.map((item, index) => (
              <button
                key={item.day}
                style={
                  index === 0
                    ? {
                        gridColumnStart:
                          ((new Date(`${item.day}T00:00:00Z`).getUTCDay() + 6) %
                            7) +
                          1,
                      }
                    : undefined
                }
                className={item.trading ? "trading" : "closed"}
                aria-pressed={selected === item.day}
                aria-label={`${item.day} ${item.trading ? "交易日" : "休市"}`}
                onClick={() => setSelected(item.day)}
              >
                <strong>{Number(item.day.slice(-2))}</strong>
                <small>{item.trading ? "交易日" : "休市"}</small>
              </button>
            ))}
          </div>
          <section className="futures-calendar-day" aria-label="交易日详情">
            {day ? (
              <>
                <h3>
                  {day.day} · {day.note}
                </h3>
                {day.trading && day.sessionsKnown === false && (
                  <p>当日交易时段尚未提供</p>
                )}
                {day.sessions.map((session) => (
                  <p key={session.label}>
                    <strong>{session.label}</strong>
                    <span>
                      {futuresTime(session.start)} 至 {futuresTime(session.end)}
                    </span>
                  </p>
                ))}
                {day.sessions.some((session) => session.label === "夜盘") && (
                  <p className="futures-note">
                    以上夜盘归属 {day.day} 交易日，起始自然日见时段。
                  </p>
                )}
              </>
            ) : (
              <p>选择日期查看交易安排。</p>
            )}
          </section>
        </div>
      </FuturesDataView>
    </Modal>
  );
}
