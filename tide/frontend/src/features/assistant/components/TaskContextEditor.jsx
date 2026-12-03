import { useEffect, useEffectEvent, useRef, useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { useAgentTasks } from "../model/AgentTasksContext";
import { periods } from "../../charts/model/periods";
import { researchTime } from "../model/research";
import { failureMessages, safeFailure } from "../../../shared/lib/readResource";

export default function TaskContextEditor({ context, save, close }) {
  const { environment } = useAgentTasks();
  const [candidate, setCandidate] = useState(context);
  const [symbol, setSymbol] = useState(context?.contract.id || "");
  const [period, setPeriod] = useState(context?.period || "日K");
  const [start, setStart] = useState(context?.candles[0]?.time ?? "");
  const [end, setEnd] = useState(context?.candles.at(-1)?.time ?? "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(!!context && !context.candles.length);
  const request = useRef(null);
  const load = (symbol, nextPeriod, controller) =>
    environment
      .loadContext(symbol, nextPeriod, controller.signal)
      .then(
        (next) => {
          if (controller.signal.aborted) return;
          setCandidate(next);
          setStart(next?.candles[0]?.time ?? "");
          setEnd(next?.candles.at(-1)?.time ?? "");
          if (!next) setError("该合约不在当前行情目录中。");
        },
        (failure) => {
          if (!controller.signal.aborted)
            setError(failureMessages[safeFailure(failure)]);
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
  const change = (symbol, nextPeriod) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSymbol(symbol);
    setPeriod(nextPeriod);
    setCandidate(null);
    setStart("");
    setEnd("");
    setError("");
    setPending(!!symbol);
    if (symbol) void load(symbol, nextPeriod, controller);
  };
  const loadInitial = useEffectEvent(async () => {
    if (context && !context.candles.length) {
      const controller = new AbortController();
      request.current = controller;
      await load(context.contract.id, context.period, controller);
    }
  });
  useEffect(() => {
    void loadInitial();
    return () => request.current?.abort();
  }, []);
  const candles = candidate?.candles || [];
  const selected = candles.filter(
    (candle) => candle.time >= start && candle.time <= end,
  );
  return (
    <Modal
      title="调整任务上下文"
      close={close}
      className="agent-task-context-dialog"
    >
      <label className="assistant-record-field">
        行情合约
        <select
          aria-label="任务合约"
          value={symbol}
          onChange={(event) => change(event.target.value, period)}
        >
          <option value="">不附带行情</option>
          {environment.contracts.map((contract) => (
            <option key={contract.id} value={contract.id}>
              {contract.name} {contract.code}
            </option>
          ))}
        </select>
      </label>
      {symbol && (
        <>
          <label className="assistant-record-field">
            周期
            <select
              aria-label="任务周期"
              value={period}
              onChange={(event) => change(symbol, event.target.value)}
            >
              {periods.map((period) => (
                <option key={period}>{period}</option>
              ))}
            </select>
          </label>
          <div className="agent-task-range-fields">
            <label className="assistant-record-field">
              开始时间
              <select
                aria-label="任务开始时间"
                value={start}
                disabled={pending || !candles.length}
                onChange={(event) => {
                  setStart(Number(event.target.value));
                  setError("");
                }}
              >
                {!candles.length && (
                  <option value="">{pending ? "加载中" : "无可用时间"}</option>
                )}
                {candles.map((candle) => (
                  <option key={candle.time} value={candle.time}>
                    {researchTime(candle.time)}
                  </option>
                ))}
              </select>
            </label>
            <label className="assistant-record-field">
              结束时间
              <select
                aria-label="任务结束时间"
                value={end}
                disabled={pending || !candles.length}
                onChange={(event) => {
                  setEnd(Number(event.target.value));
                  setError("");
                }}
              >
                {!candles.length && (
                  <option value="">{pending ? "加载中" : "无可用时间"}</option>
                )}
                {candles.map((candle) => (
                  <option
                    key={candle.time}
                    value={candle.time}
                    disabled={candle.time < start}
                  >
                    {researchTime(candle.time)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="modal-description">
            北京时间 · {selected.length} 根行情样本
          </p>
          {pending && (
            <p className="modal-description" role="status">
              正在读取行情样本
            </p>
          )}
          {!pending && !error && !candles.length && (
            <p className="modal-description" role="status">
              当前合约在该周期暂无行情样本。
            </p>
          )}
          {error && (
            <button
              className="text-button"
              onClick={() => change(symbol, period)}
            >
              重新获取行情
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="assistant-record-error">
          {error}
        </p>
      )}
      <div className="modal-footer">
        <button className="button secondary" onClick={close}>
          取消
        </button>
        <button
          className="button primary"
          disabled={pending || (!!symbol && !selected.length)}
          onClick={() => {
            if (!candidate) {
              save(null);
              return;
            }
            save({
              ...candidate,
              sampleCount: 0,
              candles: selected,
              selection: {
                startTime: selected[0].time,
                endTime: selected.at(-1).time,
              },
            });
          }}
        >
          应用上下文
        </button>
      </div>
    </Modal>
  );
}
