import { useEffect, useEffectEvent } from "react";
import { useTrading } from "../features/trading/model/TradingContext";
import { useAlerts } from "../features/alerts/model/AlertsContext";

export default function TradingNotifications() {
  const { workspace } = useTrading();
  const { publishNotification } = useAlerts();
  const publish = useEffectEvent(() => {
    for (const rule of workspace.conditions || []) {
      if (rule.status !== "generated" || !rule.orderId || !rule.triggeredAt)
        continue;
      publishNotification({
        eventId: `condition:${rule.orderId}`,
        category: "trade",
        occurredAt: rule.triggeredAt,
        title: "条件单已产生委托",
        summary: `${rule.name} · ${rule.draft.symbol} · 待发送`,
        target: {
          kind: "trade",
          accountId: rule.accountId,
          orderId: rule.orderId,
          symbol: rule.draft.symbol,
        },
      });
    }
  });
  useEffect(() => {
    publish();
  }, [workspace.conditions]);
  return null;
}
