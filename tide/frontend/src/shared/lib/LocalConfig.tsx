import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from "react";
import {
  createConfigStore,
  type ConfigAdapter,
  type ConfigParser,
  type ConfigSections,
} from "./configStore";
export { workspaceConfigKey } from "./configStore";

function useConfigController(
  defaults: ConfigSections,
  parse: ConfigParser,
  adapter?: ConfigAdapter,
  readBrowser?: () => ConfigSections | null,
) {
  const [store] = useState(() =>
    createConfigStore(defaults, parse, adapter, readBrowser),
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => {
    void store.load();
    return () => store.cancelRead();
  }, [store]);
  useEffect(() => {
    if (!state.pending) return;
    const preventLoss = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [state.pending]);
  return {
    ...state,
    remote: !!adapter,
    commit: store.commit,
    reload: store.load,
    flush: store.flush,
    readExport: store.readExport,
  };
}

const LocalConfigContext = createContext<ReturnType<
  typeof useConfigController
> | null>(null);
export function LocalConfigProvider({
  children,
  defaults,
  parse,
  adapter,
  readBrowser,
}: PropsWithChildren<{
  defaults: ConfigSections;
  parse: ConfigParser;
  adapter?: ConfigAdapter;
  readBrowser?: () => ConfigSections | null;
}>) {
  const value = useConfigController(defaults, parse, adapter, readBrowser);
  return <LocalConfigContext value={value}>{children}</LocalConfigContext>;
}
export function useLocalConfig() {
  const context = useContext(LocalConfigContext);
  if (!context) throw new Error("LocalConfigProvider is required");
  return context;
}
export function useConfigSection<T>(
  key: string,
  parse: (value: unknown) => T,
): [T, (update: (value: T) => T) => Promise<boolean>] {
  const config = useLocalConfig();
  return [
    parse(config.value[key]),
    (update) =>
      config.commit((current) => ({
        ...current,
        [key]: update(parse(current[key])),
      })),
  ];
}
