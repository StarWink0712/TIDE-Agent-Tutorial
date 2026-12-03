import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import { parseNaturalFilter } from "../model/naturalFilter";
import { initialMarketFilters, emptySmartConditions } from "../model/filters";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import FilterPresetBar from "./FilterPresetBar.jsx";
import Modal from "../../../shared/ui/Modal.jsx";

export default function NaturalLanguageFilter({
  groups,
  exchanges,
  setFilters,
  onApplied,
}) {
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const { filterPresets } = useMarketWorkspace();
  const selectedPreset = filterPresets.items.find(
    (item) => item.id === selectedPresetId,
  );
  const parse = () => {
    const result = parseNaturalFilter(prompt, groups, exchanges);
    setDraft(result.ok ? result.filters : null);
    setError(result.ok ? "" : result.error);
    setSelectedPresetId(null);
  };
  const edit = (key, value) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const editSmart = (key, value) =>
    setDraft((current) => ({
      ...current,
      smart: { ...current.smart, [key]: value },
    }));
  const validate = () => {
    const { minChange, minVolume } = draft.smart;
    if (
      (minChange !== null && !Number.isFinite(minChange)) ||
      (minVolume !== null && (!Number.isFinite(minVolume) || minVolume < 0))
    ) {
      setError("请填写有效阈值，成交量不能为负数。");
      return false;
    }
    setError("");
    return true;
  };
  const apply = () => {
    if (!validate()) return;
    setFilters(draft);
    setDraft(null);
    setError("");
    onApplied();
  };
  return (
    <section className="market-intelligence-content" aria-label="自然语言筛选">
      <form
        className="natural-filter-input"
        onSubmit={(event) => {
          event.preventDefault();
          parse();
        }}
      >
        <input
          aria-label="描述筛选条件"
          value={prompt}
          maxLength={200}
          placeholder="输入筛选条件"
          onChange={(event) => {
            setPrompt(event.target.value);
            setDraft(null);
            setError("");
            setSelectedPresetId(null);
          }}
        />
        <button className="button secondary" type="submit">
          <Icon name="sliders" size={15} />
          解析条件
        </button>
      </form>
      <FilterPresetBar
        presets={filterPresets.items}
        select={(preset) => {
          setDraft({ ...preset.filters, smart: { ...preset.filters.smart } });
          setSelectedPresetId(preset.id);
          setPrompt("");
          setError("");
        }}
        remove={filterPresets.remove}
        disabled={filterPresets.pending || filterPresets.blocked}
        create={() => {
          setDraft({
            ...initialMarketFilters,
            smart: { ...emptySmartConditions },
          });
          setSelectedPresetId(null);
          setPrompt("");
          setError("");
        }}
      />
      {filterPresets.error && !saving && (
        <p role="alert" className="intelligence-error">
          {filterPresets.error}
        </p>
      )}
      {error && (
        <p role="alert" className="intelligence-error">
          {error}
        </p>
      )}
      {draft && (
        <div className="natural-filter-preview" aria-label="待应用筛选条件">
          <h3>{selectedPreset ? selectedPreset.name : "筛选条件"}</h3>
          <div className="natural-condition-grid">
            <label>
              范围
              <select
                aria-label="筛选范围"
                value={draft.onlyFavorites ? "favorites" : "all"}
                onChange={(event) =>
                  edit("onlyFavorites", event.target.value === "favorites")
                }
              >
                <option value="all">全市场</option>
                <option value="favorites">我的自选</option>
              </select>
            </label>
            <label>
              合约类型
              <select
                aria-label="智能合约类型"
                value={draft.kind}
                onChange={(event) => edit("kind", event.target.value)}
              >
                <option value="main">主力合约</option>
                <option value="future">全部月份</option>
                <option value="continuous">主力连续</option>
              </select>
            </label>
            <label>
              交易所
              <select
                aria-label="智能交易所"
                value={draft.exchange}
                onChange={(event) => edit("exchange", event.target.value)}
              >
                {exchanges.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              品种
              <select
                aria-label="智能品种分类"
                value={draft.group}
                onChange={(event) => edit("group", event.target.value)}
              >
                {groups.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              价格方向
              <select
                aria-label="价格方向"
                value={draft.smart.priceDirection}
                onChange={(event) =>
                  editSmart("priceDirection", event.target.value)
                }
              >
                <option value="any">不限</option>
                <option value="up">上涨</option>
                <option value="down">下跌</option>
              </select>
            </label>
            <label>
              持仓方向
              <select
                aria-label="持仓方向"
                value={draft.smart.positionDirection}
                onChange={(event) =>
                  editSmart("positionDirection", event.target.value)
                }
              >
                <option value="any">不限</option>
                <option value="increase">日增仓 &gt; 0</option>
                <option value="decrease">日增仓 &lt; 0</option>
              </select>
            </label>
            <label>
              涨跌幅大于（%）
              <input
                aria-label="涨跌幅下限"
                type="number"
                step="any"
                value={draft.smart.minChange ?? ""}
                placeholder="不限"
                onChange={(event) =>
                  editSmart(
                    "minChange",
                    event.target.value === ""
                      ? null
                      : Number(event.target.value),
                  )
                }
              />
            </label>
            <label>
              成交量大于（手）
              <input
                aria-label="成交量下限"
                type="number"
                min="0"
                step="any"
                value={draft.smart.minVolume ?? ""}
                placeholder="不限"
                onChange={(event) =>
                  editSmart(
                    "minVolume",
                    event.target.value === ""
                      ? null
                      : Number(event.target.value),
                  )
                }
              />
            </label>
            <label>
              排序字段
              <select
                aria-label="智能排序字段"
                value={draft.sortKey}
                onChange={(event) => edit("sortKey", event.target.value)}
              >
                <option value="change">涨跌幅</option>
                <option value="volumeValue">成交量</option>
                <option value="positionValue">持仓量</option>
              </select>
            </label>
            <label>
              顺序
              <select
                aria-label="智能排序顺序"
                value={draft.direction}
                onChange={(event) => edit("direction", event.target.value)}
              >
                <option value="desc">降序</option>
                <option value="asc">升序</option>
              </select>
            </label>
          </div>
          <p className="intelligence-caption">
            将替换当前报价表筛选；涨跌幅相对昨结，日增仓使用报价快照字段。
          </p>
          <div className="intelligence-actions">
            <button className="button primary" onClick={apply}>
              应用到报价表
            </button>
            <button
              className="button secondary"
              onClick={() => {
                if (!validate()) return;
                setName(selectedPreset?.name || "");
                setSaving(true);
              }}
            >
              {selectedPreset ? "保存更改" : "保存为常用"}
            </button>
            <button className="text-button" onClick={() => setDraft(null)}>
              取消
            </button>
          </div>
        </div>
      )}
      {saving && (
        <Modal
          title={selectedPreset ? "编辑常用筛选" : "保存常用筛选"}
          close={() => setSaving(false)}
          closeLabel="关闭常用筛选编辑"
          className="filter-preset-editor"
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (filterPresets.pending || filterPresets.blocked) return;
              if (await filterPresets.save(name, draft, selectedPreset?.id))
                setSaving(false);
            }}
          >
            <label>
              名称
              <input
                autoFocus
                aria-label="常用筛选名称"
                value={name}
                maxLength={40}
                onChange={(event) => setName(event.target.value)}
                placeholder="为这组条件命名"
                required
              />
            </label>
            {filterPresets.error && (
              <p role="alert" className="intelligence-error">
                {filterPresets.error}
              </p>
            )}
            <div className="modal-footer">
              <span />
              <button
                type="submit"
                className="button primary"
                disabled={filterPresets.pending || filterPresets.blocked}
              >
                {filterPresets.pending ? "保存中" : "保存"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
