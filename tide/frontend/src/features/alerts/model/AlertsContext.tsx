import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { useConfigSection } from "../../../shared/lib/LocalConfig";
import {
  parseAlertConfig,
  ruleStatus,
  triggerNotification,
  validateRule,
  validAlertPrice,
} from "./rules";
import type {
  AlertAvailability,
  AlertContract,
  AlertEvent,
  AlertEventSource,
  AlertRule,
  NotificationRecord,
  RuleRuntime,
} from "./types";

interface AlertsProps {
  contracts: AlertContract[];
  availability: AlertAvailability;
  source?: AlertEventSource;
  initialNotifications?: NotificationRecord[];
}
function useAlertsController({
  contracts,
  availability,
  source,
  initialNotifications = [],
}: AlertsProps) {
  const [config, updateConfig] = useConfigSection("alerts", parseAlertConfig);
  const [notifications, setNotifications] = useState(() =>
    Array.from(
      new Map(
        initialNotifications.map((item) => [
          item.eventId,
          structuredClone(item),
        ]),
      ).values(),
    ),
  );
  const [runtime, setRuntime] = useState<Record<string, RuleRuntime>>({});
  const [notificationError, setNotificationError] = useState("");
  const remoteEvents = useRef(new Set<string>());
  const confirmedRead = useRef(new Set<string>());
  const processed = useRef(
    new Set(initialNotifications.map((item) => item.eventId)),
  );
  const fired = useRef(new Map<string, string>());
  const [drawerTab, setDrawerTab] = useState<"messages" | "rules" | null>(null);
  const [editor, setEditor] = useState<{
    contract?: AlertContract;
    rule?: AlertRule;
    copy?: boolean;
  } | null>(null);
  const [now, setNow] = useState(Date.now);
  const publishNotification = (
    notification: Omit<NotificationRecord, "read" | "trigger">,
  ) => {
    if (processed.current.has(notification.eventId)) return;
    processed.current.add(notification.eventId);
    setNotifications((current) => [
      { ...structuredClone(notification), read: false },
      ...current,
    ]);
  };
  const receive = useEffectEvent((event: AlertEvent) => {
    if (event.kind === "snapshot") {
      setRuntime(event.rules);
      setNotificationError(event.error || "");
      const previousRemote = remoteEvents.current;
      remoteEvents.current = new Set(
        event.notifications.map((item) => item.eventId),
      );
      setNotifications((current) => {
        const merged = new Map(
          current
            .filter((item) => !previousRemote.has(item.eventId))
            .map((item) => [item.eventId, item]),
        );
        for (const item of event.notifications)
          merged.set(item.eventId, {
            ...item,
            read: item.read || confirmedRead.current.has(item.eventId),
          });
        return [...merged.values()];
      });
      return;
    }
    if (event.kind === "connection") {
      setNotificationError(event.error);
      setRuntime((current) =>
        Object.fromEntries(
          Object.entries(current).map(([id, state]) => [
            id,
            state.status === "triggered"
              ? state
              : { ...state, status: "interrupted" },
          ]),
        ),
      );
      return;
    }
    if (event.kind === "notification") {
      publishNotification(event.notification);
      return;
    }
    const rule = config.rules.find(
      (item) =>
        item.id === event.ruleId && item.activationId === event.activationId,
    );
    if (
      !rule ||
      !rule.enabled ||
      fired.current.get(rule.id) === rule.activationId
    )
      return;
    const contract = contracts.find((item) => item.id === rule.symbol);
    if (
      !contract ||
      contract.kind !== "future" ||
      !validAlertPrice(rule.threshold, contract)
    )
      return;
    if (event.kind === "monitor") {
      setRuntime((current) => ({
        ...current,
        [rule.id]: { activationId: rule.activationId, status: event.status },
      }));
      return;
    }
    if (processed.current.has(event.eventId)) return;
    const notification = triggerNotification(rule, event);
    if (!notification) return;
    fired.current.set(rule.id, rule.activationId);
    processed.current.add(event.eventId);
    updateConfig((current) => ({
      rules: current.rules.map((item) =>
        item.id === rule.id && item.activationId === rule.activationId
          ? { ...item, enabled: false }
          : item,
      ),
    }));
    setRuntime((current) => ({
      ...current,
      [rule.id]: { activationId: rule.activationId, status: "triggered" },
    }));
    setNotifications((current) => [notification, ...current]);
  });
  useEffect(() => source?.subscribe((event) => receive(event)), [source]);
  // This timer refreshes deadline labels only; prices are never monitored here.
  useEffect(() => {
    const next = Math.min(
      ...config.rules
        .map((rule) => Date.parse(rule.expiresAt))
        .filter((time) => time > now),
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(next - Date.now(), 0), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [config.rules, now]);
  const save = async (draft: AlertRule) => {
    const error = validateRule(draft, contracts, Date.now());
    if (error) return error;
    const rule = {
      ...draft,
      name: draft.name.trim(),
      activationId: crypto.randomUUID(),
    };
    const saved = await updateConfig((current) => ({
      rules: current.rules.some((item) => item.id === rule.id)
        ? current.rules.map((item) => (item.id === rule.id ? rule : item))
        : [...current.rules, rule],
    }));
    return saved ? "" : "规则未保存，请检查工作区存储。";
  };
  const setEnabled = async (rule: AlertRule, enabled: boolean) => {
    if (enabled) return save({ ...rule, enabled });
    return (await updateConfig((current) => ({
      rules: current.rules.map((item) =>
        item.id === rule.id
          ? { ...item, enabled: false, activationId: crypto.randomUUID() }
          : item,
      ),
    })))
      ? ""
      : "规则未保存，请检查工作区存储。";
  };
  const remove = (id: string) =>
    updateConfig((current) => ({
      rules: current.rules.filter((item) => item.id !== id),
    }));
  const markRead = async (id?: string) => {
    const ids = notifications
      .filter((item) => (!id || item.eventId === id) && !item.read)
      .map((item) => item.eventId);
    const remoteIds = ids.filter((eventId) =>
      remoteEvents.current.has(eventId),
    );
    try {
      if (source?.markRead && remoteIds.length)
        await source.markRead(remoteIds);
    } catch (error) {
      setNotificationError(
        error instanceof Error ? error.message : "已读状态未保存。",
      );
      return;
    }
    ids.forEach((eventId) => confirmedRead.current.add(eventId));
    setNotificationError("");
    setNotifications((current) =>
      current.map((item) =>
        ids.includes(item.eventId) ? { ...item, read: true } : item,
      ),
    );
  };
  return {
    rules: config.rules,
    notifications,
    unread: notifications.filter((item) => !item.read).length,
    contracts,
    availability,
    save,
    setEnabled,
    remove,
    markRead,
    notificationError,
    backgroundMonitoring: source?.authoritative === true,
    publishNotification,
    drawerTab,
    setDrawerTab,
    editor,
    setEditor,
    create: (contract?: AlertContract) => setEditor({ contract }),
    status: (rule: AlertRule) =>
      ruleStatus(
        rule,
        runtime[rule.id],
        availability,
        now,
        contracts.find((item) => item.id === rule.symbol),
      ),
  };
}
const AlertsContext = createContext<ReturnType<
  typeof useAlertsController
> | null>(null);
export function AlertsProvider({
  children,
  ...props
}: PropsWithChildren<AlertsProps>) {
  const value = useAlertsController(props);
  return <AlertsContext value={value}>{children}</AlertsContext>;
}
export function useAlerts() {
  const value = useContext(AlertsContext);
  if (!value) throw new Error("AlertsProvider is required");
  return value;
}
