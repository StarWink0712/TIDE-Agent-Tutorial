import { useNavigate } from "react-router-dom";
import NotificationCenter from "../features/alerts/components/NotificationCenter.jsx";
import { useAlerts } from "../features/alerts/model/AlertsContext";
import type { NotificationTarget } from "../features/alerts/model/types";
import { useMarketData } from "../features/market/api/MarketDataContext";
import { useMarketWorkspace } from "../features/market/model/MarketWorkspaceContext";
import { useTrading } from "../features/trading/model/TradingContext";
import { useAgentWorkspace } from "../features/assistant/model/AgentWorkspaceContext";

export default function AlertsMenu() {
  const { setDrawerTab } = useAlerts();
  const { contracts } = useMarketData();
  const { setFocus } = useMarketWorkspace();
  const trading = useTrading();
  const agent = useAgentWorkspace();
  const navigate = useNavigate();
  const openTarget = (target: NotificationTarget) => {
    if (target.kind === "market") {
      if (!contracts.some((item) => item.id === target.symbol))
        return "该合约当前不可用，通知记录已保留。";
      setFocus(false);
      navigate(`/market/${encodeURIComponent(target.symbol)}`);
    } else if (target.kind === "trade") {
      const order = [
        ...trading.workspace.orders,
        ...(trading.accountResource.packet?.data.orders || []),
      ].find(
        (item) =>
          item.accountId === target.accountId &&
          item.id === target.orderId &&
          item.symbol === target.symbol,
      );
      if (
        !order ||
        !trading.workspace.accounts.some(
          (item) => item.id === target.accountId,
        ) ||
        !contracts.some((item) => item.id === target.symbol)
      )
        return "该账户或委托当前不可用，通知记录已保留。";
      trading.selectAccount(target.accountId);
      navigate(
        `/trade/${encodeURIComponent(target.symbol)}?order=${encodeURIComponent(target.orderId)}`,
      );
    } else {
      if (
        !agent.workspace.conversations.some(
          (item) => item.id === target.conversationId,
        )
      )
        return "该对话当前不可用，通知记录已保留。";
      agent.setWorkspace((current) => ({
        ...current,
        activeConversationId: target.conversationId,
      }));
      navigate("/assistant");
    }
    setDrawerTab(null);
    return "";
  };
  return <NotificationCenter openTarget={openTarget} />;
}
