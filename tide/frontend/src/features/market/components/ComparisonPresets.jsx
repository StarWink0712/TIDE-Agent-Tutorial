import { useState } from "react";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import { useMarketData } from "../api/MarketDataContext";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";
import Icon from "../../../shared/ui/Icon.jsx";

export default function ComparisonPresets({ onLoad, canSave = false }) {
  const market = useMarketWorkspace();
  const { contracts } = useMarketData();
  const storage = useLocalConfig();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selected = market.config.comparisons.find(
    (item) => item.id === selectedId,
  );
  const save = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (
      !trimmed ||
      trimmed.length > 40 ||
      market.config.comparisons.some(
        (item) => item.id !== selected?.id && item.name === trimmed,
      )
    ) {
      setError("请输入不重复的组合名称，最多 40 个字。");
      return;
    }
    const preset = {
      id: selected?.id || crypto.randomUUID(),
      name: trimmed,
      symbols: [...market.comparisonIds],
      ...market.comparisonScope,
    };
    if (
      await market.updateConfig((current) => ({
        ...current,
        comparisons: selected
          ? current.comparisons.map((item) =>
              item.id === selected.id ? preset : item,
            )
          : [...current.comparisons, preset],
      }))
    ) {
      setSelectedId(preset.id);
      setEditing(false);
      setNotice("组合已保存");
    }
  };
  return (
    <div className="market-comparison-presets">
      <div className="market-preset-controls">
        <label>
          对比组合
          <select
            aria-label="已保存对比组合"
            value={selected?.id || ""}
            onChange={(event) => {
              setSelectedId(event.target.value);
              setEditing(false);
              setRemoving(false);
              setError("");
              setNotice("");
            }}
          >
            <option value="">选择组合</option>
            {market.config.comparisons.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button secondary"
          disabled={!selected}
          onClick={() => {
            const missing = selected.symbols.filter(
              (id) => !contracts.some((item) => item.id === id),
            );
            if (missing.length) {
              setError(`合约当前不可用：${missing.join("、")}`);
              return;
            }
            market.setComparisonIds(selected.symbols);
            market.setComparisonScope({
              period: selected.period,
              count: selected.count,
            });
            setError("");
            onLoad?.();
          }}
        >
          加载组合
        </button>
        {canSave && (
          <button
            className="text-button"
            disabled={market.comparisonIds.length < 2}
            onClick={() => {
              setSelectedId("");
              setName("");
              setEditing(true);
              setRemoving(false);
              setError("");
              setNotice("");
            }}
          >
            <Icon name="plus" size={14} />
            保存新组合
          </button>
        )}
        {selected && canSave && (
          <button
            className="text-button"
            disabled={market.comparisonIds.length < 2}
            onClick={() => {
              setName(selected.name);
              setEditing(true);
              setRemoving(false);
              setError("");
              setNotice("");
            }}
          >
            更新组合
          </button>
        )}
        {selected && (
          <button
            className="text-button"
            onClick={() => {
              setRemoving(true);
              setEditing(false);
            }}
          >
            删除组合
          </button>
        )}
      </div>
      {editing && (
        <form className="market-inline-form" onSubmit={save}>
          <input
            aria-label="组合名称"
            value={name}
            maxLength={40}
            placeholder="组合名称"
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
          />
          <button className="button primary" type="submit">
            保存组合
          </button>
          <button
            className="text-button"
            type="button"
            onClick={() => setEditing(false)}
          >
            取消
          </button>
        </form>
      )}
      {removing && selected && (
        <div className="market-group-confirm">
          <p>删除「{selected.name}」？</p>
          <button className="text-button" onClick={() => setRemoving(false)}>
            取消
          </button>
          <button
            className="button secondary"
            onClick={async () => {
              if (
                await market.updateConfig((current) => ({
                  ...current,
                  comparisons: current.comparisons.filter(
                    (item) => item.id !== selected.id,
                  ),
                }))
              ) {
                setSelectedId("");
                setRemoving(false);
                setNotice("");
              }
            }}
          >
            确认删除组合
          </button>
        </div>
      )}
      {(error || storage.error) && (
        <p className="intelligence-error" role="alert">
          {error || storage.error}
        </p>
      )}
      {notice && (
        <p className="market-inline-notice" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
