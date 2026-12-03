import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import {
  failureMessages,
  safeFailure,
  type FailureCode,
} from "../../../shared/lib/readResource";

export type ServiceKind = "business" | "market" | "account" | "model" | "mcp";
export interface ServiceDescriptor {
  id: string;
  kind: ServiceKind;
  name: string;
  configured: boolean;
  enabled: boolean;
  revision: number;
  href: string;
}
export type ConnectionStatus =
  | "unconfigured"
  | "disabled"
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "failed";
export const connectionLabels: Record<ConnectionStatus, string> = {
  unconfigured: "未配置",
  disabled: "已停用",
  disconnected: "未连接",
  connecting: "连接中",
  connected: "已连接",
  reconnecting: "重连中",
  failed: "连接失败",
};
export interface ConnectionState {
  status: ConnectionStatus;
  updatedAt: string | null;
  error: FailureCode | null;
  occurrences: number;
  revision: number;
}
// Adapters check availability only. No order, cancellation, tool or model execution.
export type ConnectionProbe = (
  service: ServiceDescriptor,
  signal: AbortSignal,
) => Promise<void>;
function initialState(service: ServiceDescriptor): ConnectionState {
  return {
    status: !service.configured
      ? "unconfigured"
      : !service.enabled
        ? "disabled"
        : "disconnected",
    updatedAt: null,
    error: null,
    occurrences: 0,
    revision: service.revision,
  };
}

function useConnectionController(
  services: ServiceDescriptor[],
  probe?: ConnectionProbe,
) {
  const [stored, setStored] = useState<Record<string, ConnectionState>>({});
  const pending = useRef(
    new Map<string, { revision: number; controller: AbortController }>(),
  );
  useEffect(() => {
    const requests = pending.current;
    for (const [id, request] of requests) {
      const service = services.find((item) => item.id === id);
      if (
        !service ||
        service.revision !== request.revision ||
        !service.enabled
      ) {
        request.controller.abort();
        requests.delete(id);
      }
    }
  }, [services]);
  useEffect(() => {
    const requests = pending.current;
    return () => {
      requests.forEach(({ controller }) => controller.abort());
      requests.clear();
    };
  }, [probe]);
  const states = Object.fromEntries(
    services.map((service) => [
      service.id,
      stored[service.id]?.revision === service.revision
        ? stored[service.id]
        : initialState(service),
    ]),
  );
  const check = async (id: string) => {
    const service = services.find((item) => item.id === id);
    if (
      !probe ||
      !service?.configured ||
      !service.enabled ||
      pending.current.has(id)
    )
      return;
    const controller = new AbortController();
    pending.current.set(id, { revision: service.revision, controller });
    const previous = states[id];
    setStored((current) => ({
      ...current,
      [id]: {
        ...previous,
        status:
          previous.error || previous.status === "connected"
            ? "reconnecting"
            : "connecting",
      },
    }));
    try {
      await probe(service, controller.signal);
      if (!controller.signal.aborted)
        setStored((current) => ({
          ...current,
          [id]: {
            ...initialState(service),
            status: "connected",
            updatedAt: new Date().toISOString(),
          },
        }));
    } catch (error) {
      if (!controller.signal.aborted)
        setStored((current) => ({
          ...current,
          [id]: {
            status: "failed",
            error: safeFailure(error),
            updatedAt: new Date().toISOString(),
            revision: service.revision,
            occurrences: previous.occurrences + 1,
          },
        }));
    } finally {
      if (pending.current.get(id)?.controller === controller)
        pending.current.delete(id);
    }
  };
  return { services, states, check, canCheck: !!probe };
}
const ConnectionContext = createContext<ReturnType<
  typeof useConnectionController
> | null>(null);
export function ConnectionProvider({
  services,
  probe,
  children,
}: PropsWithChildren<{
  services: ServiceDescriptor[];
  probe?: ConnectionProbe;
}>) {
  const value = useConnectionController(services, probe);
  return <ConnectionContext value={value}>{children}</ConnectionContext>;
}
export function useConnections() {
  const value = useContext(ConnectionContext);
  if (!value) throw new Error("ConnectionProvider is required");
  return value;
}
export function diagnosticSnapshot(
  services: ServiceDescriptor[],
  states: Record<string, ConnectionState>,
) {
  return services.map((service, index) => {
    const state = states[service.id];
    // Deliberately omit user names, instance IDs, URLs and configuration fields.
    return {
      source: `${service.kind}-${index + 1}`,
      status: state.status,
      updatedAt: state.updatedAt,
      code: state.error,
      summary: state.error ? failureMessages[state.error] : null,
      occurrences: state.occurrences,
    };
  });
}
