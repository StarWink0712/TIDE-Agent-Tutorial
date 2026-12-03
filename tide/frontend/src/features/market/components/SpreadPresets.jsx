import { useState } from "react";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";
import Modal from "../../../shared/ui/Modal.jsx";

export default function SpreadPresets({ selection, load, canSave }) {
  const { config, updateConfig } = useMarketWorkspace();
  const storage = useLocalConfig();
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selected = config.spreads.find((item) => item.id === selectedId);
  const edit = (preset) => {
    setEditing({ id: preset?.id || crypto.randomUUID() });
    setName(preset?.name || "");
    setError("");
    setNotice("");
  };
  return (
    <div className="futures-presets">
      <div className="futures-controls">
        <label>
          观察组合
          <select
            aria-label="已保存价差组合"
            value={selected?.id || ""}
            onChange={(event) => {
              setSelectedId(event.target.value);
              setNotice("");
              setError("");
            }}
          >
            <option value="">选择组合</option>
            {config.spreads.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button secondary"
          disabled={!selected}
          onClick={() => {
            setError(load(selected));
            setNotice("");
          }}
        >
          加载观察组合
        </button>
        <button
          className="text-button"
          disabled={!canSave}
          onClick={() => edit(null)}
        >
          保存新观察组合
        </button>
        {selected && (
          <>
            <button
              className="text-button"
              disabled={!canSave}
              onClick={() => edit(selected)}
            >
              更新观察组合
            </button>
            <button className="text-button" onClick={() => setRemoving(true)}>
              删除观察组合
            </button>
          </>
        )}
      </div>
      {(error || storage.error) && !editing && (
        <p className="futures-error" role="alert">
          {error || storage.error}
        </p>
      )}
      {notice && (
        <p role="status" className="futures-note">
          {notice}
        </p>
      )}
      {editing && (
        <Modal title="保存价差观察组合" close={() => setEditing(null)}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const trimmed = name.trim();
              if (
                !trimmed ||
                trimmed.length > 40 ||
                config.spreads.some(
                  (item) => item.id !== editing.id && item.name === trimmed,
                )
              ) {
                setError("请输入不重复的名称，最多 40 个字。");
                return;
              }
              const preset = { id: editing.id, name: trimmed, ...selection };
              if (
                await updateConfig((current) => ({
                  ...current,
                  spreads: current.spreads.some((item) => item.id === preset.id)
                    ? current.spreads.map((item) =>
                        item.id === preset.id ? preset : item,
                      )
                    : [...current.spreads, preset],
                }))
              ) {
                setSelectedId(preset.id);
                setEditing(null);
                setNotice("观察组合已保存");
              }
            }}
          >
            <label className="assistant-record-field">
              组合名称
              <input
                aria-label="价差组合名称"
                value={name}
                maxLength={40}
                onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }}
              />
            </label>
            <p className="modal-description">
              {selection.a} − {selection.b} · {selection.period} ·{" "}
              {selection.count || "全部"} 根
            </p>
            {(error || storage.error) && (
              <p role="alert" className="futures-error">
                {error || storage.error}
              </p>
            )}
            <div className="modal-footer">
              <button
                type="button"
                className="button secondary"
                onClick={() => setEditing(null)}
              >
                取消
              </button>
              <button className="button primary" type="submit">
                保存观察组合
              </button>
            </div>
          </form>
        </Modal>
      )}
      {removing && selected && (
        <Modal title="删除价差观察组合" close={() => setRemoving(false)}>
          <p>删除「{selected.name}」？</p>
          {storage.error && <p role="alert">{storage.error}</p>}
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setRemoving(false)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={async () => {
                if (
                  await updateConfig((current) => ({
                    ...current,
                    spreads: current.spreads.filter(
                      (item) => item.id !== selected.id,
                    ),
                  }))
                ) {
                  setRemoving(false);
                  setSelectedId("");
                  setNotice("");
                }
              }}
            >
              确认删除观察组合
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
