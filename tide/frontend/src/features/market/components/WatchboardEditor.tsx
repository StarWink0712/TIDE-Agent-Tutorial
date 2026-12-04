import { useState } from "react";
import { useMarketData } from "../api/MarketDataContext";
import {
  boardColumns,
  type BoardColumn,
  type WatchboardBody,
} from "../model/watchboard";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";

export default function WatchboardEditor({
  initial,
  prefillSymbols = [],
  title,
  save,
  close,
}: {
  initial?: WatchboardBody;
  prefillSymbols?: string[];
  title: string;
  save: (title: string, body: WatchboardBody) => void | Promise<void>;
  close: () => void;
}) {
  const { contracts } = useMarketData();
  const [name, setName] = useState(title);
  const [symbols, setSymbols] = useState(() => {
    if (initial) return initial.symbols;
    return [...new Set(prefillSymbols)]
      .filter(
        (id) =>
          id &&
          id.length <= 128 &&
          (!contracts.length || contracts.some((item) => item.id === id)),
      )
      .slice(0, 16);
  });
  const [columns, setColumns] = useState<BoardColumn[]>(
    initial?.columns ??
      (prefillSymbols.length
        ? ["last", "change", "position"]
        : ["last", "bid", "ask"]),
  );
  const [period, setPeriod] = useState<WatchboardBody["period"]>(
    initial?.period ?? (prefillSymbols.length ? "日K" : "1分钟"),
  );
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState(() =>
    symbols.some((id) => !id.startsWith("KQ.m@")) ? "fixed" : "main",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const options = contracts
    .filter(
      (item) =>
        (mode === "main"
          ? item.kind === "continuous" && item.underlyingId
          : item.kind === "future") &&
        `${item.name} ${item.id} ${item.productKey}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .slice(0, 40);
  return (
    <Modal
      title={initial ? "编辑看板" : "新建看板"}
      close={close}
      className="market-watchboard-editor"
      eyebrow=""
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          setError("");
          if (!name.trim() || !symbols.length || !columns.length) {
            setError("请填写标题，选择合约和报价列。");
            return;
          }
          try {
            setSaving(true);
            await save(name.trim(), {
              kind: "watchboard",
              symbols,
              columns,
              period,
            });
          } catch (failure) {
            setError(
              failure instanceof Error ? failure.message : "无法保存看板。",
            );
          } finally {
            setSaving(false);
          }
        }}
      >
        <label>
          看板名称
          <input
            aria-label="看板名称"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="market-watchboard-search">
          <input
            aria-label="搜索看板合约"
            placeholder="搜索品种或合约代码"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="合约跟踪方式"
            value={mode}
            onChange={(event) => setMode(event.target.value)}
          >
            <option value="main">跟踪主力</option>
            <option value="fixed">固定月份</option>
          </select>
        </div>
        <div className="market-watchboard-selected" aria-label="已选看板合约">
          {symbols.map((symbol) => (
            <button
              type="button"
              key={symbol}
              onClick={() =>
                setSymbols(symbols.filter((item) => item !== symbol))
              }
            >
              {contracts.find((item) => item.id === symbol)?.name ?? symbol}
              <Icon name="close" size={12} />
            </button>
          ))}
        </div>
        <div
          className="market-watchboard-options"
          role="group"
          aria-label="选择看板合约"
        >
          {options.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                checked={symbols.includes(item.id)}
                disabled={!symbols.includes(item.id) && symbols.length >= 16}
                onChange={(event) =>
                  setSymbols(
                    event.target.checked
                      ? [...symbols, item.id]
                      : symbols.filter((symbol) => symbol !== item.id),
                  )
                }
              />
              <span>
                {item.name}
                <small>
                  {item.kind === "continuous" ? item.underlyingId : item.code}
                </small>
              </span>
            </label>
          ))}
          {!options.length && (
            <p>{contracts.length ? "没有匹配的合约" : "请先连接数据服务"}</p>
          )}
        </div>
        <fieldset>
          <legend>报价列</legend>
          {Object.entries(boardColumns).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={columns.some((column) => column === key)}
                onChange={(event) => {
                  const column = Object.keys(boardColumns).find(
                    (column): column is BoardColumn => column === key,
                  );
                  if (column)
                    setColumns(
                      event.target.checked
                        ? [...columns, column]
                        : columns.filter((item) => item !== column),
                    );
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <label>
          走势图周期
          <select
            aria-label="看板走势图周期"
            value={period}
            onChange={(event) =>
              setPeriod(event.target.value === "日K" ? "日K" : "1分钟")
            }
          >
            <option>1分钟</option>
            <option>日K</option>
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="modal-footer">
          <span>{symbols.length} / 16 个合约</span>
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button className="button primary" type="submit" disabled={saving}>
            {initial ? "保存修改" : "创建看板"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
