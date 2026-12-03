import { act, renderHook } from "@testing-library/react";
import { createElement, type PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initialMarketFilters } from "./filters";
import { filterPresetsKey, useFilterPresets } from "./useFilterPresets";
import {
  LocalConfigProvider,
  workspaceConfigKey,
} from "../../../shared/lib/LocalConfig";
import {
  parseWorkspaceConfig,
  readBrowserWorkspace,
  workspaceDefaults,
} from "../../../app/workspaceConfig";

const defaults = workspaceDefaults([]);
function wrapper({ children }: PropsWithChildren) {
  return createElement(
    LocalConfigProvider,
    {
      defaults,
      parse: parseWorkspaceConfig,
      readBrowser: () => readBrowserWorkspace(defaults),
    },
    children,
  );
}

beforeEach(() => {
  window.localStorage.removeItem(filterPresetsKey);
  window.localStorage.removeItem(workspaceConfigKey);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.removeItem(filterPresetsKey);
});

it.each([
  "invalid JSON",
  JSON.stringify([{ id: "broken", name: "test", filters: {} }]),
])(
  "reports unreadable preset data without silently overwriting it: %s",
  (raw) => {
    window.localStorage.setItem(filterPresetsKey, raw);
    const { result } = renderHook(useFilterPresets, { wrapper });
    expect(result.current.error).not.toBe("");
    expect(result.current.items).toEqual([]);
    expect(window.localStorage.getItem(filterPresetsKey)).toBe(raw);
  },
);

it("keeps the previous saved state when browser storage fails", async () => {
  const { result } = renderHook(useFilterPresets, { wrapper });
  await act(async () => {
    await result.current.save("主力", initialMarketFilters);
  });
  const before = window.localStorage.getItem(workspaceConfigKey);
  vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage unavailable");
  });
  await act(async () => {
    expect(
      await result.current.save("金属", {
        ...initialMarketFilters,
        group: "金属",
      }),
    ).toBe(false);
  });
  expect(result.current.items).toHaveLength(1);
  expect(result.current.error).toContain("保存失败");
  expect(window.localStorage.getItem(workspaceConfigKey)).toBe(before);
  await act(async () => {
    expect(await result.current.remove(result.current.items[0].id)).toBe(false);
  });
  expect(result.current.items).toHaveLength(1);
});
