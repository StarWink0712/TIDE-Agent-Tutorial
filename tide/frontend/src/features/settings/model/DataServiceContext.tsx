import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from "react";
import type { DataServiceAdapter } from "../api/dataService";
import { createDataServiceStore } from "./dataServiceStore";

function useDataServiceController(adapter?: DataServiceAdapter) {
  const store = useMemo(() => createDataServiceStore(adapter), [adapter]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  return {
    available: !!adapter,
    ...state,
    refresh: store.refresh,
    save: store.save,
    connect: store.connect,
    disconnect: store.disconnect,
  };
}
const DataServiceContext = createContext<ReturnType<
  typeof useDataServiceController
> | null>(null);
export function DataServiceProvider({
  adapter,
  children,
}: PropsWithChildren<{ adapter?: DataServiceAdapter }>) {
  const value = useDataServiceController(adapter);
  return <DataServiceContext value={value}>{children}</DataServiceContext>;
}
export function useDataService() {
  return useContext(DataServiceContext);
}
