import { useContext, useEffect, useRef, useState } from "react";
import { CandleLoaderContext } from "../../charts/model/CandleResource";
import { AnalysisLoaderContext } from "../api/AnalysisContext";
import type { MarketContract, MarketDataSource } from "../api/types";
import { alignMarketSeries, type AlignedMarketSeries } from "./seriesAnalysis";

export function useSeriesAnalysis(
  source: MarketDataSource,
  contracts: MarketContract[],
  period: string,
  count: number,
) {
  const load = useContext(CandleLoaderContext);
  const loadAnalysis = useContext(AnalysisLoaderContext);
  const request = useRef<AbortController | null>(null);
  const key = JSON.stringify([contracts.map(({ id }) => id), period, count]);
  const [state, setState] = useState<{
    key: string;
    result: AlignedMarketSeries | null;
    error: string;
    pending: boolean;
  } | null>(null);
  useEffect(() => () => request.current?.abort(), [key]);

  const clear = () => {
    request.current?.abort();
    setState(null);
  };
  const generate = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ key, result: null, error: "", pending: true });
    try {
      if ((load || loadAnalysis) && contracts.length > 16)
        throw new Error("一次最多分析 16 个合约，请缩小自选范围。");
      if (loadAnalysis) {
        const result = await loadAnalysis(
          contracts,
          period,
          count,
          controller.signal,
        );
        if (!controller.signal.aborted)
          setState({ key, result, error: "", pending: false });
        return;
      }
      const packets = load
        ? await Promise.all(
            contracts.map((item) => load(item, period, controller.signal)),
          )
        : null;
      if (controller.signal.aborted) return;
      const snapshots = new Map(
        contracts.map((contract, index) => [
          contract.id,
          packets ? packets[index].data : source.getCandles(contract, period),
        ]),
      );
      const result = alignMarketSeries(
        {
          ...source,
          getCandles: (contract) => snapshots.get(contract.id) || [],
        },
        contracts,
        period,
        count,
      );
      setState({ key, result, error: "", pending: false });
    } catch (error) {
      if (!controller.signal.aborted)
        setState({
          key,
          result: null,
          pending: false,
          error: error instanceof Error ? error.message : "无法读取分析样本。",
        });
    }
  };
  return {
    result: state?.key === key ? state.result : null,
    error: state?.key === key ? state.error : "",
    pending: state?.key === key && state.pending,
    stale: !!state?.result && state.key !== key,
    generate,
    clear,
  };
}
