export const workspaceConfigKey = "tide.workspace.v1";
export type ConfigSections = Record<string, unknown>;
export type ConfigParser = (value: unknown) => ConfigSections;
export interface RemoteConfigSnapshot {
  revision: number;
  document: unknown | null;
}
export interface ConfigAdapter {
  load(signal: AbortSignal): Promise<RemoteConfigSnapshot>;
  save(
    value: ConfigSections,
    revision: number,
    migrationSource?: "browser_v1",
  ): Promise<RemoteConfigSnapshot>;
}
export class ConfigConflict extends Error {}
export class ConfigRejected extends Error {}

interface ConfigState {
  value: ConfigSections;
  revision: number;
  error: string;
  blocked: boolean;
  loading: boolean;
  pending: boolean;
  recovery: "local" | "reload" | null;
}
type Changes = ConfigSections | ((value: ConfigSections) => ConfigSections);

export function createConfigStore(
  defaults: ConfigSections,
  parse: ConfigParser,
  adapter?: ConfigAdapter,
  readBrowser?: () => ConfigSections | null,
) {
  const readLocal =
    readBrowser ||
    (() => {
      const raw = localStorage.getItem(workspaceConfigKey);
      return raw === null ? null : parse(JSON.parse(raw));
    });
  const initial: ConfigState = {
    value: defaults,
    revision: 0,
    error: "",
    blocked: !!adapter,
    loading: !!adapter,
    pending: false,
    recovery: null,
  };
  if (!adapter) {
    try {
      initial.value = readLocal() ?? defaults;
    } catch {
      initial.error = "无法读取工作区配置。请在设置中导入备份或恢复默认。";
      initial.blocked = true;
      initial.recovery = "local";
    }
  }
  let state = initial;
  let read: AbortController | null = null;
  let queue = Promise.resolve();
  let pending = 0;
  const listeners = new Set<() => void>();
  const publish = (next: ConfigState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const accept = (snapshot: RemoteConfigSnapshot) => {
    publish({
      ...state,
      value: snapshot.document === null ? defaults : parse(snapshot.document),
      revision: snapshot.revision,
      error: "",
      blocked: false,
      loading: false,
      recovery: null,
    });
  };
  const normalize = (changes: Changes) =>
    parse({
      schemaVersion: 1,
      sections:
        typeof changes === "function"
          ? changes(state.value)
          : { ...state.value, ...changes },
    });
  const canCommit = (recover: boolean) =>
    !state.loading &&
    (!state.blocked || (recover && state.recovery === "local"));
  const localCommit = (changes: Changes, recover: boolean) => {
    if (!canCommit(recover)) return false;
    try {
      const value = normalize(changes);
      localStorage.setItem(
        workspaceConfigKey,
        JSON.stringify({ schemaVersion: 1, sections: value }),
      );
      publish({ ...state, value, error: "", blocked: false, recovery: null });
      return true;
    } catch (error) {
      publish({
        ...state,
        error:
          error instanceof Error &&
          !["QuotaExceededError", "SecurityError"].includes(error.name)
            ? `保存失败：${error.message}`
            : "保存失败，请检查浏览器存储空间与权限。",
      });
      return false;
    }
  };
  const store = {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async load() {
      if (!adapter || pending) return;
      read?.abort();
      const current = new AbortController();
      read = current;
      publish({
        ...state,
        blocked: true,
        loading: true,
        error: "",
        recovery: null,
      });
      try {
        const snapshot = await adapter.load(current.signal);
        if (current.signal.aborted) return;
        if (snapshot.document !== null) {
          accept(snapshot);
          return;
        }
        accept(snapshot);
        let legacy: ConfigSections | null = null;
        try {
          legacy = readLocal();
        } catch {
          publish({
            ...state,
            blocked: true,
            error: "浏览器中的旧配置无法读取。请导入有效备份或恢复默认。",
            recovery: "local",
          });
          return;
        }
        if (legacy) {
          publish({ ...state, loading: true, blocked: true });
          try {
            const migrated = await adapter.save(
              legacy,
              snapshot.revision,
              "browser_v1",
            );
            if (!current.signal.aborted) accept(migrated);
          } catch (error) {
            if (!(error instanceof ConfigConflict)) throw error;
            const latest = await adapter.load(current.signal);
            if (!current.signal.aborted) accept(latest);
          }
        }
      } catch (error) {
        if (!current.signal.aborted)
          publish({
            ...state,
            blocked: true,
            loading: false,
            recovery: "reload",
            error:
              error instanceof Error
                ? `工作区读取失败：${error.message}`
                : "工作区读取失败，请重新读取。",
          });
      }
    },
    cancelRead() {
      read?.abort();
    },
    commit(changes: Changes, recover = false): Promise<boolean> {
      if (!adapter) return Promise.resolve(localCommit(changes, recover));
      pending++;
      publish({ ...state, pending: true });
      const result = queue.then(async () => {
        if (!canCommit(recover)) return false;
        let value: ConfigSections;
        try {
          value = normalize(changes);
        } catch (error) {
          publish({
            ...state,
            error:
              error instanceof Error
                ? `保存失败：${error.message}`
                : "工作区配置无效。",
          });
          return false;
        }
        try {
          accept(await adapter.save(value, state.revision));
          return true;
        } catch (error) {
          if (error instanceof ConfigRejected) {
            publish({ ...state, error: `保存失败：${error.message}` });
            return false;
          }
          publish({
            ...state,
            blocked: true,
            recovery: "reload",
            error:
              error instanceof ConfigConflict
                ? "工作区已被其他窗口更新，请重新读取后再修改。"
                : "保存未确认，原配置已保留。请重新读取工作区后再操作。",
          });
          return false;
        }
      });
      queue = result.then(() => {
        pending--;
        publish({ ...state, pending: pending > 0 });
      });
      return result;
    },
    async flush() {
      await queue;
      return !state.error && !state.blocked && !state.pending;
    },
    async readExport(): Promise<ConfigSections> {
      if (!(await store.flush())) throw new Error("工作区尚未保存。");
      if (!adapter) return state.value;
      const snapshot = await adapter.load(new AbortController().signal);
      return snapshot.document === null ? defaults : parse(snapshot.document);
    },
  };
  return store;
}
