import Icon from "../../../shared/ui/Icon.jsx";
import { useAlerts } from "../model/AlertsContext";
export default function AlertButton({ contract, label = false }) {
  const { rules, create } = useAlerts();
  const count = rules.filter((rule) => rule.symbol === contract.id).length;
  return (
    <button
      className={`icon-button alerts-inline ${count ? "has-rules" : ""}`}
      aria-label={`添加提醒 ${contract.name} ${contract.code}`}
      title={count ? `已设置 ${count} 条提醒，点击添加` : "添加价格提醒"}
      onClick={() => create(contract)}
    >
      <Icon name="bell" size={16} />
      {label && (
        <span>
          提醒
          {count > 0 && <small className="alerts-inline-count">{count}</small>}
        </span>
      )}
    </button>
  );
}
