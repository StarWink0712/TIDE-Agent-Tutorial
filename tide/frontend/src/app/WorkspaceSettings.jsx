import { useLocalConfig } from "../shared/lib/LocalConfig";
import { useMarketData } from "../features/market/api/MarketDataContext";
import { useChartSettings } from "../features/charts/model/ChartSettingsContext";
import WorkspaceSettingsPanel from "../features/settings/components/WorkspaceSettingsPanel.jsx";
import {
  exportBackup,
  inspectBackup,
  omitUnknownSymbols,
  parseWorkspaceConfig,
  workspaceDefaults,
} from "./workspaceConfig";
import { downloadText } from "../shared/lib/downloadText";

export default function WorkspaceSettings() {
  const storage = useLocalConfig();
  const data = useMarketData();
  const chart = useChartSettings();
  const snapshot = parseWorkspaceConfig({
    schemaVersion: 1,
    sections: storage.value,
  });
  const defaults = workspaceDefaults(data.initialFavorites);
  const available = data.contracts.map((item) => item.id);
  return (
    <WorkspaceSettingsPanel
      snapshot={snapshot}
      error={storage.error}
      blocked={storage.blocked}
      saving={storage.pending}
      loading={storage.loading}
      remote={storage.remote}
      reload={storage.remote ? storage.reload : undefined}
      exportConfig={async () =>
        downloadText(
          `tide-workspace-${new Date().toISOString().slice(0, 10)}.json`,
          exportBackup(await storage.readExport()),
        )
      }
      inspectFile={(text) =>
        inspectBackup(text, available.length ? available : null, data.contracts)
      }
      applyBackup={async (preview) => {
        const imported = available.length
          ? omitUnknownSymbols(preview.sections, available)
          : preview.sections;
        const saved = await storage.commit(
          {
            ...imported,
            alerts: {
              rules: imported.alerts.rules.map((rule) => ({
                ...rule,
                activationId: crypto.randomUUID(),
              })),
            },
          },
          true,
        );
        if (saved) chart.setEvidence(null);
        return saved;
      }}
      resetCategory={async (category) => {
        let changes;
        if (category === "all") changes = defaults;
        else if (
          category === "chart" ||
          category === "display" ||
          category === "alerts"
        )
          changes = { [category]: defaults[category] };
        else if (category === "watchlists")
          changes = {
            market: {
              ...snapshot.market,
              favorites: defaults.market.favorites,
              groups: [],
            },
          };
        else
          changes = {
            market: {
              ...snapshot.market,
              [category]: defaults.market[category],
            },
          };
        const saved = await storage.commit(changes, category === "all");
        if (saved && (category === "all" || category === "chart"))
          chart.setEvidence(null);
        return saved;
      }}
    />
  );
}
