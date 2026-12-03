import {
  createContext,
  useContext,
  useSyncExternalStore,
  type PropsWithChildren,
} from "react";
import type { LiveMarketSource } from "./liveMarket";
import type { MarketDataSource } from "./types";
import {
  useReadResource,
  type DataPacket,
  type ReadLoader,
  type ReadState,
} from "../../../shared/lib/readResource";
const MarketDataContext = createContext<MarketDataSource | null>(null);
const MarketResourceContext = createContext<ReturnType<
  typeof useReadResource<MarketDataSource>
> | null>(null);
const idleState: ReadState<MarketDataSource> = {
  packet: null,
  pending: false,
  error: null,
  failedAt: null,
};
const idleSubscribe = () => () => {};
const idleSnapshot = () => idleState;
export function MarketDataProvider({
  source,
  initial,
  loader,
  live,
  children,
}: PropsWithChildren<{
  source: MarketDataSource;
  initial: DataPacket<MarketDataSource> | null;
  loader?: ReadLoader<MarketDataSource>;
  live?: LiveMarketSource;
}>) {
  const loaded = useReadResource(initial, live ? undefined : loader);
  const streamed = useSyncExternalStore(
    live?.subscribe || idleSubscribe,
    live?.getSnapshot || idleSnapshot,
  );
  const resource = live ? { ...streamed, retry: live.retry } : loaded;
  return (
    <MarketDataContext value={resource.packet?.data ?? source}>
      <MarketResourceContext value={resource}>{children}</MarketResourceContext>
    </MarketDataContext>
  );
}
export function useMarketData() {
  const source = useContext(MarketDataContext);
  if (!source) throw new Error("MarketDataProvider is required");
  return source;
}
export function useMarketResource() {
  const resource = useContext(MarketResourceContext);
  if (!resource) throw new Error("MarketDataProvider is required");
  return resource;
}
