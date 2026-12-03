import { beforeEach, expect, it, vi } from "vitest";
import {
  parseWorkspaceConfig,
  readBrowserWorkspace,
  workspaceDefaults,
} from "./workspaceConfig";
import { filterPresetsKey } from "../features/market/model/filterPresets";
import { initialMarketFilters } from "../features/market/model/filters";
import {
  ConfigConflict,
  createConfigStore,
  workspaceConfigKey,
  type ConfigAdapter,
  type RemoteConfigSnapshot,
} from "../shared/lib/configStore";

beforeEach(() => localStorage.clear());
const defaults = () => workspaceDefaults([]);
const document = (sections = defaults()) => ({ schemaVersion: 1, sections });

it("creates separate nested display defaults for every workspace", () => {
  const first = defaults();
  first.display.layout.watchlistWidth = 250;
  expect(defaults().display.layout.watchlistWidth).toBe(206);
});
function backend(
  initial: RemoteConfigSnapshot = { revision: 0, document: null },
) {
  let state = structuredClone(initial);
  const adapter: ConfigAdapter = {
    load: vi.fn(async () => structuredClone(state)),
    save: vi.fn(async (value, revision) => {
      if (revision !== state.revision) throw new ConfigConflict("conflict");
      state = {
        revision: revision + 1,
        document: { schemaVersion: 1, sections: structuredClone(value) },
      };
      return structuredClone(state);
    }),
  };
  return adapter;
}

it("migrates browser data once, then uses server data without writing localStorage", async () => {
  const legacy = document(workspaceDefaults(["SHFE.cu2701"]));
  localStorage.setItem(workspaceConfigKey, JSON.stringify(legacy));
  const adapter = backend();
  const store = createConfigStore(defaults(), parseWorkspaceConfig, adapter);
  await store.load();
  expect(adapter.save).toHaveBeenCalledWith(legacy.sections, 0, "browser_v1");
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  await store.commit((current) => ({
    ...current,
    display: { showAgent: false, compact: true },
  }));
  expect(setItem).not.toHaveBeenCalled();
  const restarted = createConfigStore(
    defaults(),
    parseWorkspaceConfig,
    adapter,
  );
  await restarted.load();
  expect(adapter.save).toHaveBeenCalledTimes(2);
  expect(restarted.getSnapshot().value.display).toEqual({
    ...defaults().display,
    showAgent: false,
    compact: true,
    theme: "light",
  });
  setItem.mockRestore();
});

it("queues changes against the last committed revision and does not announce success early", async () => {
  const adapter = backend({ revision: 1, document: document() });
  const original = adapter.save;
  let finish: (() => void) | undefined;
  adapter.save = vi.fn(async (...args: Parameters<ConfigAdapter["save"]>) => {
    if (args[1] === 1)
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    return original(...args);
  });
  const store = createConfigStore(defaults(), parseWorkspaceConfig, adapter);
  await store.load();
  const first = store.commit((value) => ({
    ...value,
    display: { showAgent: false, compact: false },
  }));
  const second = store.commit((value) => ({
    ...value,
    market: {
      ...parseWorkspaceConfig(documentFrom(value)).market,
      favorites: ["SHFE.cu2701"],
    },
  }));
  await Promise.resolve();
  expect(store.getSnapshot().pending).toBe(true);
  expect(store.getSnapshot().value.display).toEqual(defaults().display);
  finish!();
  expect(await first).toBe(true);
  expect(await second).toBe(true);
  expect(await store.flush()).toBe(true);
  expect(store.getSnapshot().revision).toBe(3);
  expect(store.getSnapshot().value.display).toEqual({
    ...defaults().display,
    showAgent: false,
    compact: false,
    theme: "light",
  });
  expect(adapter.save).toHaveBeenLastCalledWith(expect.any(Object), 2);
});
const documentFrom = (sections: Record<string, unknown>) => ({
  schemaVersion: 1,
  sections,
});

it("blocks stale-tab writes without replacing either the server or the last local snapshot", async () => {
  const adapter = backend({ revision: 1, document: document() });
  const first = createConfigStore(defaults(), parseWorkspaceConfig, adapter);
  const second = createConfigStore(defaults(), parseWorkspaceConfig, adapter);
  await first.load();
  await second.load();
  expect(
    await first.commit({ display: { showAgent: false, compact: true } }),
  ).toBe(true);
  expect(
    await second.commit({ display: { showAgent: true, compact: true } }),
  ).toBe(false);
  expect(second.getSnapshot()).toMatchObject({
    revision: 1,
    blocked: true,
    recovery: "reload",
  });
  expect(await second.commit(defaults(), true)).toBe(false);
  await second.load();
  expect(second.getSnapshot().value.display).toEqual({
    ...defaults().display,
    showAgent: false,
    compact: true,
    theme: "light",
  });
});

it("keeps confirmed data and blocks queued writes after a transport failure", async () => {
  const adapter = backend({ revision: 1, document: document() });
  adapter.save = vi.fn().mockRejectedValue(new Error("connection lost"));
  const store = createConfigStore(defaults(), parseWorkspaceConfig, adapter);
  await store.load();
  const save = store.commit({ display: { showAgent: false, compact: true } });
  const later = store.commit(defaults());
  expect(await save).toBe(false);
  expect(await later).toBe(false);
  expect(adapter.save).toHaveBeenCalledOnce();
  expect(store.getSnapshot().value).toEqual(defaults());
  expect(store.getSnapshot().error).toContain("保存未确认");
});

it("keeps corrupt legacy data untouched until an explicit reset", async () => {
  localStorage.setItem(workspaceConfigKey, "broken-json");
  const adapter = backend();
  const store = createConfigStore(defaults(), parseWorkspaceConfig, adapter);
  await store.load();
  expect(store.getSnapshot()).toMatchObject({
    blocked: true,
    recovery: "local",
  });
  expect(adapter.save).not.toHaveBeenCalled();
  expect(await store.commit(defaults(), true)).toBe(true);
  expect(localStorage.getItem(workspaceConfigKey)).toBe("broken-json");
});

it("migrates standalone presets into an empty server and never restores deleted presets", async () => {
  const presets = [{ id: "p", name: "常用", filters: initialMarketFilters }];
  localStorage.setItem(filterPresetsKey, JSON.stringify(presets));
  const adapter = backend();
  const read = () => readBrowserWorkspace(defaults());
  const store = createConfigStore(
    defaults(),
    parseWorkspaceConfig,
    adapter,
    read,
  );
  await store.load();
  expect(adapter.save).toHaveBeenCalledWith(
    { ...defaults(), market: { ...defaults().market, filterPresets: presets } },
    0,
    "browser_v1",
  );
  await store.commit(defaults());
  const restarted = createConfigStore(
    defaults(),
    parseWorkspaceConfig,
    adapter,
    read,
  );
  await restarted.load();
  expect(restarted.getSnapshot().value).toEqual(defaults());
  expect(adapter.save).toHaveBeenCalledTimes(2);
  expect(localStorage.getItem(filterPresetsKey)).toBe(JSON.stringify(presets));
});

it("merges legacy presets only when the browser workspace has no preset field", async () => {
  const presets = [{ id: "p", name: "常用", filters: initialMarketFilters }];
  const old = document(workspaceDefaults(["SHFE.cu2701"]));
  const { filterPresets: unused, ...market } = old.sections.market;
  expect(unused).toEqual([]);
  localStorage.setItem(
    workspaceConfigKey,
    JSON.stringify({ ...old, sections: { ...old.sections, market } }),
  );
  localStorage.setItem(filterPresetsKey, JSON.stringify(presets));
  const read = () => readBrowserWorkspace(defaults());
  const store = createConfigStore(
    defaults(),
    parseWorkspaceConfig,
    undefined,
    read,
  );
  expect(store.getSnapshot().value).toEqual({
    ...old.sections,
    market: { ...old.sections.market, filterPresets: presets },
  });
  expect(await store.commit(defaults())).toBe(true);
  expect(read()).toEqual(defaults());
  localStorage.setItem(filterPresetsKey, "broken");
  expect(read()).toEqual(defaults());
});

it("does not turn corrupt presets or a null document into an empty migrated workspace", async () => {
  localStorage.setItem(filterPresetsKey, "broken");
  const adapter = backend();
  const store = createConfigStore(
    defaults(),
    parseWorkspaceConfig,
    adapter,
    () => readBrowserWorkspace(defaults()),
  );
  await store.load();
  expect(store.getSnapshot().blocked).toBe(true);
  expect(adapter.save).not.toHaveBeenCalled();
  localStorage.removeItem(filterPresetsKey);
  localStorage.setItem(workspaceConfigKey, "null");
  expect(() => readBrowserWorkspace(defaults())).toThrow();
});
