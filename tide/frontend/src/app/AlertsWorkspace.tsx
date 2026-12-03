import type { PropsWithChildren } from "react";
import { AlertsProvider } from "../features/alerts/model/AlertsContext";
import type {
  AlertEventSource,
  NotificationRecord,
} from "../features/alerts/model/types";
import {
  useMarketData,
  useMarketResource,
} from "../features/market/api/MarketDataContext";
import { useConnections } from "../features/settings/model/ConnectionContext";

export default function AlertsWorkspace({
  children,
  source,
  notifications,
}: PropsWithChildren<{
  source?: AlertEventSource;
  notifications?: NotificationRecord[];
}>) {
  const { contracts } = useMarketData();
  const resource = useMarketResource();
  const { states } = useConnections();
  const services = [states.business, states.market];
  return (
    <AlertsProvider
      contracts={contracts}
      source={source}
      initialNotifications={notifications}
      availability={{
        connected:
          services.every((state) => state.status === "connected") &&
          !!resource.packet,
        interrupted:
          services.some((state) =>
            ["failed", "reconnecting"].includes(state.status),
          ) || !!resource.error,
        freshness: resource.packet?.freshness,
        session: resource.packet?.session,
      }}
    >
      {children}
    </AlertsProvider>
  );
}
