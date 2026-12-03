import Icon from "../../../shared/ui/Icon.jsx";
import { emptySmartConditions } from "../model/filters";

export default function SmartFilterChips({ filters, setFilters }) {
  const conditions = [
    {
      key: "priceDirection",
      label: { any: "", up: "报价上涨", down: "报价下跌" }[
        filters.smart.priceDirection
      ],
    },
    {
      key: "positionDirection",
      label: { any: "", increase: "日增仓 > 0", decrease: "日增仓 < 0" }[
        filters.smart.positionDirection
      ],
    },
    {
      key: "minChange",
      label:
        filters.smart.minChange !== null &&
        `涨跌幅 > ${filters.smart.minChange}%`,
    },
    {
      key: "minVolume",
      label:
        filters.smart.minVolume !== null &&
        `成交量 > ${filters.smart.minVolume} 手`,
    },
  ].filter((item) => item.label);
  if (!conditions.length) return null;
  return (
    <div className="natural-active" aria-label="已应用量价条件">
      <span>已应用</span>
      {conditions.map(({ key, label }) => (
        <button
          className="natural-condition-chip"
          key={key}
          aria-label={`移除条件 ${label}`}
          onClick={() =>
            setFilters((current) => ({
              ...current,
              smart: { ...current.smart, [key]: emptySmartConditions[key] },
            }))
          }
        >
          {label}
          <Icon name="close" size={12} />
        </button>
      ))}
      <button
        className="text-button"
        onClick={() =>
          setFilters((current) => ({
            ...current,
            smart: { ...emptySmartConditions },
          }))
        }
      >
        清除量价条件
      </button>
    </div>
  );
}
