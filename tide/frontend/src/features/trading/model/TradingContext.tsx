import {
  createContext,
  useContext,
  useState,
  useMemo,
  useRef,
  useEffect,
  useEffectEvent,
  type SetStateAction,
  type PropsWithChildren,
} from "react";
import type {
  TradingAccount,
  TradingPreview,
  TradingWorkspace,
  AccountTradingSettings,
  ConditionalOrder,
  OrderDraft,
  TradingSampleSource,
  TradingSampleEvent,
} from "./types";
import type { MarketContract } from "../../market/api/types";
import { useMarketData } from "../../market/api/MarketDataContext";
import { saveAccount, submitPreviewOrder } from "./trading";
import { defaultTradingSettings, validateTradingSettings } from "./protection";
import {
  applyTradingSampleEvent,
  conditionEditable,
  expireConditions,
  validateCondition,
} from "./conditions";
import {
  useReadResource,
  type DataPacket,
} from "../../../shared/lib/readResource";
type AccountSnapshot = Omit<TradingPreview, "account">;
type AccountLoader = (
  accountId: string,
  signal: AbortSignal,
) => Promise<DataPacket<AccountSnapshot>>;

function useTradingController(
  preview: TradingPreview | null,
  accountLoader?: AccountLoader,
  sampleSource?: TradingSampleSource,
) {
  const { contracts } = useMarketData();
  const [connectionRevisions, setConnectionRevisions] = useState<
    Record<string, number>
  >({});
  const [workspace, updateWorkspace] = useState<TradingWorkspace>({
    accounts: preview ? [preview.account] : [],
    activeAccountId: preview?.account.id || "",
    orders: preview?.orders || [],
    readOnly: false,
    events: [],
    settings: {},
    conditions: [],
  });
  const current = useRef(workspace);
  const setWorkspace = (update: SetStateAction<TradingWorkspace>) => {
    const next =
      typeof update === "function" ? update(current.current) : update;
    current.current = next;
    updateWorkspace(next);
  };
  const [dataUsername, updateDataUsername] = useState("");
  const revise = (id: string) =>
    setConnectionRevisions((current) => ({
      ...current,
      [id]: (current[id] || 0) + 1,
    }));
  const setDataUsername = (username: string) => {
    revise("market");
    updateDataUsername(username);
  };
  const activeAccount = workspace.accounts.find(
    (item) => item.id === workspace.activeAccountId,
  );
  const activeAccountId = activeAccount?.id || "";
  const accountRevision =
    connectionRevisions[`account:${activeAccountId}`] || 0;
  const accountReadScope = useMemo(
    () => ({ id: activeAccountId, revision: accountRevision }),
    [activeAccountId, accountRevision],
  );
  const accountInitial = useMemo(
    () =>
      activeAccount?.mode === "preview" && preview
        ? {
            data: preview,
            updatedAt: `${preview.funds.tradingDay}T${preview.funds.updatedAt}+08:00`,
          }
        : null,
    [activeAccount, preview],
  );
  const loader = useMemo(
    () =>
      accountLoader && accountReadScope.id
        ? (signal: AbortSignal) => accountLoader(accountReadScope.id, signal)
        : undefined,
    [accountLoader, accountReadScope],
  );
  const accountResource = useReadResource<AccountSnapshot>(
    accountInitial,
    loader,
  );
  const selectAccount = (id: string) =>
    setWorkspace((current) =>
      current.activeAccountId === id
        ? current
        : {
            ...current,
            activeAccountId: id,
            readOnly: current.settings?.[id]?.readOnly || false,
            settings: {
              ...current.settings,
              [current.activeAccountId]: {
                ...(current.settings?.[current.activeAccountId] ||
                  defaultTradingSettings()),
                readOnly: current.readOnly,
              },
            },
          },
    );
  const save = (account: TradingAccount) => {
    revise(`account:${account.id}`);
    setWorkspace((current) => saveAccount(current, account));
  };
  const remove = (id: string) =>
    setWorkspace((current) => {
      const accounts = current.accounts.filter(
        (item) => item.id !== id || item.mode === "preview",
      );
      const nextId =
        current.activeAccountId === id
          ? accounts[0]?.id || ""
          : current.activeAccountId;
      return {
        ...current,
        accounts,
        activeAccountId: nextId,
        readOnly:
          current.activeAccountId === id
            ? current.settings?.[nextId]?.readOnly || false
            : current.readOnly,
        conditions: current.conditions?.filter((rule) => rule.accountId !== id),
      };
    });
  const settings = {
    ...(workspace.settings?.[activeAccountId] || defaultTradingSettings()),
    readOnly: workspace.readOnly,
  };
  const saveSettings = (next: AccountTradingSettings) => {
    if (!activeAccount) return "请先选择交易账户。";
    const error = validateTradingSettings(next);
    if (error) return error;
    setWorkspace((state) => ({
      ...state,
      readOnly: next.readOnly,
      settings: {
        ...state.settings,
        [state.activeAccountId]: structuredClone(next),
      },
    }));
    return "";
  };
  const snapshotReady =
    !!accountResource.packet &&
    !accountResource.pending &&
    !accountResource.error &&
    !["stale", "waiting"].includes(accountResource.packet.freshness || "") &&
    !accountResource.packet.partial;
  const submitOrder = (
    draft: OrderDraft,
    contract: MarketContract,
    id: string,
  ) => {
    if (!snapshotReady) return "账户数据不可用，请重新获取后核对。";
    try {
      setWorkspace(
        submitPreviewOrder(
          current.current,
          draft,
          contract,
          accountResource.packet?.data.positions || [],
          id,
          new Date().toISOString(),
        ),
      );
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "委托未保存。";
    }
  };
  const saveCondition = (rule: ConditionalOrder) => {
    if (!snapshotReady) return "账户数据不可用，请重新获取后核对。";
    const existing = current.current.conditions?.find(
      (item) => item.id === rule.id,
    );
    if (existing && !conditionEditable(existing))
      return "请先暂停条件，再修改。";
    const contract = contracts.find((item) => item.id === rule.draft.symbol);
    if (!contract) return "请选择可交易的合约。";
    const issue = validateCondition(
      rule,
      current.current,
      contract,
      accountResource.packet?.data.positions || [],
      Date.now(),
    );
    if (issue) return issue;
    const saved = {
      ...structuredClone(rule),
      name: rule.name.trim(),
      activationId: crypto.randomUUID(),
      lastEventAt: new Date().toISOString(),
      triggerPrice: null,
      triggeredAt: null,
      orderId: null,
      message: "",
    };
    setWorkspace((state) => ({
      ...state,
      conditions: existing
        ? state.conditions?.map((item) => (item.id === rule.id ? saved : item))
        : [...(state.conditions || []), saved],
    }));
    return "";
  };
  const pauseCondition = (id: string) =>
    setWorkspace((state) => ({
      ...state,
      conditions: state.conditions?.map((rule) =>
        rule.id === id &&
        rule.accountId === state.activeAccountId &&
        ["pending", "monitoring"].includes(rule.status)
          ? {
              ...rule,
              status: "paused",
              activationId: crypto.randomUUID(),
              message: "",
            }
          : rule,
      ),
    }));
  const receiveSample = useEffectEvent((event: TradingSampleEvent) => {
    if (accountLoader || !preview) return;
    setWorkspace((state) =>
      applyTradingSampleEvent(state, event, contracts, preview.positions),
    );
  });
  useEffect(
    () => sampleSource?.subscribe((event) => receiveSample(event)),
    [sampleSource],
  );
  const expire = useEffectEvent(() =>
    setWorkspace((state) => expireConditions(state, Date.now())),
  );
  useEffect(() => {
    const deadlines = (workspace.conditions || [])
      .filter((rule) =>
        ["pending", "monitoring", "paused"].includes(rule.status),
      )
      .map((rule) => Date.parse(rule.expiresAt));
    const next = Math.min(...deadlines);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      expire,
      Math.min(Math.max(0, next - Date.now()), 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [workspace.conditions]);
  return {
    settings,
    saveSettings,
    snapshotReady,
    submitOrder,
    saveCondition,
    pauseCondition,
    connectionRevisions,
    accountResource,
    preview,
    workspace,
    setWorkspace,
    activeAccount,
    selectAccount,
    saveAccount: save,
    removeAccount: remove,
    dataUsername,
    setDataUsername,
  };
}
const TradingContext = createContext<ReturnType<
  typeof useTradingController
> | null>(null);
export function TradingProvider({
  children,
  preview,
  accountLoader,
  sampleSource,
}: PropsWithChildren<{
  preview: TradingPreview | null;
  accountLoader?: AccountLoader;
  sampleSource?: TradingSampleSource;
}>) {
  const value = useTradingController(preview, accountLoader, sampleSource);
  return <TradingContext value={value}>{children}</TradingContext>;
}
export function useTrading() {
  const value = useContext(TradingContext);
  if (!value) throw new Error("TradingProvider is required");
  return value;
}
