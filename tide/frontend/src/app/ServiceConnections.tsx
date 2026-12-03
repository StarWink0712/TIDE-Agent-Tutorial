import {
  useEffect,
  useEffectEvent,
  useMemo,
  type PropsWithChildren,
} from "react";
import { usePreferences } from "../features/settings/model/PreferencesContext";
import { providers } from "../features/settings/model/providers";
import {
  ConnectionProvider,
  type ConnectionProbe,
  type ServiceDescriptor,
  useConnections,
} from "../features/settings/model/ConnectionContext";
import { useTrading } from "../features/trading/model/TradingContext";
import { useDataService } from "../features/settings/model/DataServiceContext";

function CheckBusinessOnOpen() {
  const { check } = useConnections();
  const checkBusiness = useEffectEvent(() => {
    void check("business");
  });
  useEffect(() => {
    checkBusiness();
  }, []);
  return null;
}

export default function ServiceConnections({
  children,
  probe,
  autoCheckBusiness = false,
}: PropsWithChildren<{
  probe?: ConnectionProbe;
  autoCheckBusiness?: boolean;
}>) {
  const { configs, mcpServices, connectionRevisions } = usePreferences();
  const dataService = useDataService();
  const liveData = dataService?.available ? dataService.status : null;
  const {
    workspace,
    dataUsername,
    connectionRevisions: tradingRevisions,
  } = useTrading();
  const services = useMemo<ServiceDescriptor[]>(
    () => [
      {
        id: "business",
        kind: "business",
        name: "本地业务服务",
        configured: true,
        enabled: true,
        revision: 0,
        href: "/settings?section=data",
      },
      {
        id: "market",
        kind: "market",
        name: "行情上游 · 天勤",
        configured: dataService?.available
          ? !!liveData?.configured
          : !!dataUsername,
        enabled: true,
        revision: liveData?.updatedAt
          ? Date.parse(liveData.updatedAt)
          : tradingRevisions.market || 0,
        href: "/settings?section=data",
      },
      ...workspace.accounts
        .filter((account) => account.mode !== "preview")
        .map((account): ServiceDescriptor => ({
          id: `account:${account.id}`,
          kind: "account",
          name: account.name,
          configured: true,
          enabled: true,
          revision: tradingRevisions[`account:${account.id}`] || 0,
          href: `/accounts?account=${encodeURIComponent(account.id)}`,
        })),
      ...providers.map((provider): ServiceDescriptor => ({
        id: `model:${provider.id}`,
        kind: "model",
        name: provider.name,
        configured: !!configs[provider.id],
        enabled: configs[provider.id]?.enabled ?? true,
        revision: connectionRevisions[`model:${provider.id}`] || 0,
        href: `/settings?provider=${provider.id}`,
      })),
      ...mcpServices.map((service): ServiceDescriptor => ({
        id: `mcp:${service.id}`,
        kind: "mcp",
        name: service.name,
        configured: true,
        enabled: service.enabled,
        revision: connectionRevisions[`mcp:${service.id}`] || 0,
        href: `/settings?section=mcp&service=${encodeURIComponent(service.id)}`,
      })),
    ],
    [
      configs,
      mcpServices,
      connectionRevisions,
      workspace.accounts,
      dataUsername,
      tradingRevisions,
      liveData,
      dataService?.available,
    ],
  );
  return (
    <ConnectionProvider services={services} probe={probe}>
      {autoCheckBusiness && <CheckBusinessOnOpen />}
      {children}
    </ConnectionProvider>
  );
}
