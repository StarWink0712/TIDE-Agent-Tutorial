import Icon from "../../../shared/ui/Icon.jsx";

const groups = [
  {
    name: "主图",
    items: [
      ["ma", "MA"],
      ["boll", "BOLL"],
    ],
  },
  {
    name: "副图",
    items: [
      ["volume", "成交量"],
      ["openInterest", "持仓量"],
      ["macd", "MACD"],
      ["rsi", "RSI"],
    ],
  },
];

export default function IndicatorMenu({ period, settings, toggle, edit }) {
  return (
    <details
      className="chart-indicator-menu"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary").focus();
        }
      }}
    >
      <summary aria-label="图表指标">
        <Icon name="sliders" size={14} />
        指标
      </summary>
      <div className="chart-indicator-popover">
        {groups.map((group) => (
          <div
            className="indicator-toggle-group"
            key={group.name}
            role="group"
            aria-label={`${group.name}指标`}
          >
            <span>{group.name}</span>
            {group.items.map(([key, label]) => {
              const disabled = group.name === "主图" && period === "分时";
              const active = settings.enabled[key] && !disabled;
              return (
                <button
                  key={key}
                  className={active ? "active" : ""}
                  aria-pressed={active}
                  disabled={disabled}
                  title={disabled ? "切换至 K 线周期后可用" : undefined}
                  onClick={() => toggle(key)}
                >
                  {active && <Icon name="check" size={12} />}
                  {label}
                </button>
              );
            })}
          </div>
        ))}
        <button
          className="text-button"
          onClick={(event) => {
            event.currentTarget.closest("details").open = false;
            edit();
          }}
        >
          指标参数
        </button>
      </div>
    </details>
  );
}
