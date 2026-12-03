import type {
  DataCredentials,
  DataServiceAdapter,
  DataServiceStatus,
} from "../api/dataService";

interface State {
  status: DataServiceStatus | null;
  error: string;
  pending: boolean;
  checking: boolean;
}

export function createDataServiceStore(adapter?: DataServiceAdapter) {
  let state: State = {
    status: null,
    error: "",
    pending: false,
    checking: !!adapter,
  };
  let active = false;
  let request: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const cancelRead = () => {
    clearTimeout(timer);
    request?.abort();
    request = null;
  };
  function schedule() {
    clearTimeout(timer);
    if (!active || state.pending) return;
    const phase = state.status?.phase;
    if (phase === "connecting" || phase === "disconnecting")
      timer = setTimeout(() => {
        void refresh();
      }, 1000);
    else if (phase === "connected")
      timer = setTimeout(() => {
        void refresh();
      }, 10000);
  }
  async function refresh() {
    if (!adapter || !active || state.pending || request) return;
    clearTimeout(timer);
    const current = new AbortController();
    request = current;
    publish({ checking: true });
    let received = false;
    try {
      const status = await adapter.status(current.signal);
      if (!current.signal.aborted) {
        received = true;
        publish({ status, error: "" });
      }
    } catch (error) {
      if (!current.signal.aborted)
        publish({
          error:
            error instanceof Error ? error.message : "无法读取数据连接状态。",
        });
    } finally {
      if (request === current) {
        request = null;
        publish({ checking: false });
        if (received) schedule();
      }
    }
  }
  async function perform(
    operation: () => Promise<DataServiceStatus>,
  ): Promise<boolean> {
    if (!active || state.pending) return false;
    cancelRead();
    publish({ pending: true, checking: false, error: "" });
    try {
      publish({ status: await operation() });
      return true;
    } catch (error) {
      publish({
        error: error instanceof Error ? error.message : "数据服务操作失败。",
      });
      return false;
    } finally {
      publish({ pending: false });
      schedule();
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      active = true;
      void refresh();
    },
    stop() {
      active = false;
      cancelRead();
    },
    refresh,
    save: (value: DataCredentials) =>
      adapter ? perform(() => adapter.save(value)) : Promise.resolve(false),
    connect: () =>
      adapter ? perform(() => adapter.connect()) : Promise.resolve(false),
    disconnect: () =>
      adapter ? perform(() => adapter.disconnect()) : Promise.resolve(false),
  };
}
