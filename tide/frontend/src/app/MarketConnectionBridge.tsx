import { useEffect } from "react";
import { useDataService } from "../features/settings/model/DataServiceContext";
import type { LiveMarketSource } from "../features/market/api/liveMarket";

export default function MarketConnectionBridge({
  source,
}: {
  source?: LiveMarketSource;
}) {
  const service = useDataService();
  const phase = service?.status?.phase;
  useEffect(() => {
    if (!source) return;
    if (phase === "connected") void source.start();
    else source.stop();
    return () => source.stop();
  }, [source, phase]);
  return null;
}
