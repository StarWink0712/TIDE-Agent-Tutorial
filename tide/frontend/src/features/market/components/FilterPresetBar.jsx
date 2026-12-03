import Icon from "../../../shared/ui/Icon.jsx";

export default function FilterPresetBar({
  presets,
  select,
  remove,
  create,
  disabled,
}) {
  return (
    <div className="filter-preset-bar">
      {presets.length > 0 && <span>常用</span>}
      <div className="filter-preset-list" aria-label="常用筛选">
        {presets.map((preset) => (
          <span className="filter-preset" key={preset.id}>
            <button
              onClick={() => select(preset)}
              aria-label={`使用常用筛选 ${preset.name}`}
            >
              {preset.name}
            </button>
            <button
              onClick={() => remove(preset.id)}
              aria-label={`删除常用筛选 ${preset.name}`}
              title="删除常用筛选"
              disabled={disabled}
            >
              <Icon name="close" size={12} />
            </button>
          </span>
        ))}
      </div>
      <button className="text-button" onClick={create}>
        <Icon name="plus" size={14} />
        新建条件
      </button>
    </div>
  );
}
