import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { useConnections } from "./ConnectionContext";
import { usePreferences } from "./PreferencesContext";
import {
  defaultToolPolicy,
  parseMcpDirectory,
  toolBlockReason,
  toolKey,
  type Authorization,
  type McpDirectory,
  type McpDirectoryLoader,
  type ToolPolicy,
} from "./mcpTools";
import {
  safeFailure,
  type FailureCode,
} from "../../../shared/lib/readResource";
import { callSnapshot, type McpCall } from "./mcpCalls";

type DirectoryState = {
  revision: number;
  loader: McpDirectoryLoader;
  connectedAt: string | null;
} & (
  | { status: "loading" }
  | { status: "failed"; error: FailureCode }
  | { status: "ready"; directory: McpDirectory }
);
const noCalls: McpCall[] = [];
export interface TaskNavigation {
  has(id: string): boolean;
  open(id: string): void;
}
function useMcpController(
  loader?: McpDirectoryLoader,
  callRecords: McpCall[] = noCalls,
) {
  const { services, states: connections } = useConnections();
  const { mcpServices, configs } = usePreferences();
  const [stored, setStored] = useState<Record<string, DirectoryState>>({});
  const [servicePolicies, setServicePolicies] = useState<
    Record<string, Authorization>
  >({});
  const [toolPolicies, setToolPolicies] = useState<Record<string, ToolPolicy>>(
    {},
  );
  const [history, setHistory] = useState<McpCall[]>([]);
  const pending = useRef(
    new Map<string, { controller: AbortController; revision: number }>(),
  );
  useEffect(() => {
    const secrets = [
      ...mcpServices.map((service) => service.token),
      ...Object.values(configs).map((config) => config.apiKey),
    ];
    setHistory((current) => {
      const byId = new Map(current.map((call) => [call.id, call]));
      for (const call of callRecords)
        if (!byId.has(call.id)) byId.set(call.id, callSnapshot(call, secrets));
      return [...byId.values()].map((call) => callSnapshot(call, secrets));
    });
  }, [callRecords, mcpServices, configs]);
  useEffect(() => {
    for (const [id, request] of pending.current) {
      const service = services.find((item) => item.id === `mcp:${id}`);
      if (
        !service?.enabled ||
        service.revision !== request.revision ||
        connections[service.id]?.status !== "connected"
      ) {
        request.controller.abort();
        pending.current.delete(id);
      }
    }
  }, [services, connections]);
  useEffect(() => {
    const requests = pending.current;
    return () => {
      requests.forEach(({ controller }) => controller.abort());
      requests.clear();
    };
  }, [loader]);
  const states = Object.fromEntries(
    mcpServices.map((service) => {
      const descriptor = services.find(
        (item) => item.id === `mcp:${service.id}`,
      );
      return [
        service.id,
        stored[service.id]?.revision === descriptor?.revision &&
        stored[service.id]?.loader === loader &&
        stored[service.id]?.connectedAt ===
          connections[`mcp:${service.id}`]?.updatedAt &&
        service.enabled
          ? stored[service.id]
          : undefined,
      ];
    }),
  );
  const canLoad = (id: string) =>
    !!loader && connections[`mcp:${id}`]?.status === "connected";
  const load = async (id: string) => {
    const service = services.find((item) => item.id === `mcp:${id}`);
    if (!loader || !service?.enabled || !canLoad(id) || pending.current.has(id))
      return;
    const controller = new AbortController();
    const stamp = {
      revision: service.revision,
      loader,
      connectedAt: connections[service.id].updatedAt,
    };
    pending.current.set(id, { controller, revision: service.revision });
    setStored((current) => ({
      ...current,
      [id]: { ...stamp, status: "loading" },
    }));
    try {
      const directory = parseMcpDirectory(
        await loader(service, controller.signal),
      );
      if (!controller.signal.aborted)
        setStored((current) => ({
          ...current,
          [id]: { ...stamp, status: "ready", directory },
        }));
    } catch (error) {
      if (!controller.signal.aborted)
        setStored((current) => ({
          ...current,
          [id]: { ...stamp, status: "failed", error: safeFailure(error) },
        }));
    } finally {
      if (pending.current.get(id)?.controller === controller)
        pending.current.delete(id);
    }
  };
  const getPolicy = (key: string) => toolPolicies[key] || defaultToolPolicy;
  const options = mcpServices.flatMap((service) => {
    const state = states[service.id];
    if (state?.status !== "ready") return [];
    return state.directory.tools.map((tool) => {
      const ref = {
        serviceId: service.id,
        toolId: tool.id,
        version: tool.version,
      };
      const policy = getPolicy(toolKey(ref));
      return {
        ref,
        tool,
        serviceName: service.name,
        policy,
        isSample: state.directory.isSample,
        revision: state.revision,
        blocked: toolBlockReason(
          service.enabled &&
            connections[`mcp:${service.id}`]?.status === "connected",
          tool,
          servicePolicies[service.id] || "ask",
          policy,
        ),
      };
    });
  });
  return {
    states,
    load,
    canLoad,
    hasLoader: !!loader,
    options,
    history,
    recordCalls: (calls: McpCall[]) => {
      const secrets = [
        ...mcpServices.map((service) => service.token),
        ...Object.values(configs).map((config) => config.apiKey),
      ];
      setHistory((current) => {
        const newCalls = calls.filter(
          (call) => !current.some((item) => item.id === call.id),
        );
        return newCalls.length
          ? [...current, ...newCalls.map((call) => callSnapshot(call, secrets))]
          : current;
      });
    },
    getPolicy,
    servicePolicies,
    setServiceAuthorization: (id: string, authorization: Authorization) =>
      setServicePolicies((current) => ({ ...current, [id]: authorization })),
    setToolPolicy: (key: string, changes: Partial<ToolPolicy>) =>
      setToolPolicies((current) => ({
        ...current,
        [key]: { ...(current[key] || defaultToolPolicy), ...changes },
      })),
  };
}
const McpToolsContext = createContext<
  | (ReturnType<typeof useMcpController> & { taskNavigation?: TaskNavigation })
  | null
>(null);
export function McpToolsProvider({
  children,
  loader,
  callRecords,
  taskNavigation,
}: PropsWithChildren<{
  loader?: McpDirectoryLoader;
  callRecords?: McpCall[];
  taskNavigation?: TaskNavigation;
}>) {
  const value = useMcpController(loader, callRecords);
  return (
    <McpToolsContext value={{ ...value, taskNavigation }}>
      {children}
    </McpToolsContext>
  );
}
export function useMcpTools() {
  const context = useContext(McpToolsContext);
  if (!context) throw new Error("McpToolsProvider is required");
  return context;
}
