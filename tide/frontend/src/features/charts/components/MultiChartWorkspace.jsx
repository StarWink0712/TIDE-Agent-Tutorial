import ChartAnalysis from "../ChartAnalysis.jsx";
import { usePaneViewports } from "../model/usePaneViewports";

export default function MultiChartWorkspace({
  layout,
  change,
  dataSource,
  chart,
  openResearch,
  openRangeResearch,
}) {
  const { viewports, changeViewport } = usePaneViewports(layout);
  const changePane = (pane, values = {}) => {
    const next = { ...pane, ...values };
    return change({
      ...layout,
      activeId: pane.id,
      panes: layout.panes.map((item) =>
        item.id === pane.id
          ? next
          : { ...item, symbol: layout.linkSymbol ? next.symbol : item.symbol },
      ),
    });
  };
  return (
    <div className="chart-multi-grid" aria-label={`${layout.count}图看盘`}>
      {layout.panes.slice(0, layout.count).map((pane, index) => {
        const contract = dataSource.contracts.find(
          (item) => item.id === pane.symbol,
        );
        const active = layout.activeId === pane.id;
        return (
          <section
            className={`chart-multi-pane panel ${active ? "active" : ""}`}
            aria-label={`图表 ${index + 1}`}
            key={pane.id}
            onPointerDownCapture={() => {
              if (!active && contract) changePane(pane);
            }}
            onFocusCapture={() => {
              if (!active && contract) changePane(pane);
            }}
          >
            <header className="chart-pane-header">
              <button
                className="text-button"
                aria-pressed={active}
                disabled={!contract}
                onClick={() => changePane(pane)}
              >
                图表 {index + 1}
                {active ? " · 当前" : ""}
              </button>
              <select
                aria-label={`图表 ${index + 1} 合约`}
                value={contract ? pane.symbol : ""}
                onChange={(event) =>
                  changePane(pane, { symbol: event.target.value })
                }
              >
                <option value="" disabled>
                  选择合约
                </option>
                {dataSource.contracts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.code}
                  </option>
                ))}
              </select>
            </header>
            {contract ? (
              <ChartAnalysis
                key={`${pane.symbol}:${pane.period}`}
                contract={contract}
                period={pane.period}
                setPeriod={(period) => changePane(pane, { period })}
                dataSource={dataSource}
                settings={chart.settings}
                setSettings={chart.setSettings}
                evidence={
                  chart.evidence?.contractId === pane.symbol &&
                  chart.evidence.period === pane.period
                    ? chart.evidence
                    : null
                }
                clearEvidence={() => chart.setEvidence(null)}
                analyze={async (samples) => {
                  if (await changePane(pane))
                    openResearch(contract, pane.period, 20, "market", samples);
                }}
                askRange={async (start, end, question, samples) => {
                  if (await changePane(pane))
                    openRangeResearch(
                      contract,
                      pane.period,
                      start,
                      end,
                      question,
                      "market",
                      samples,
                    );
                }}
                linkedViewport={viewports[pane.id]}
                onWindowChanged={(range) => changeViewport(pane.id, range)}
              />
            ) : (
              <div className="chart-empty">请选择合约</div>
            )}
          </section>
        );
      })}
    </div>
  );
}
