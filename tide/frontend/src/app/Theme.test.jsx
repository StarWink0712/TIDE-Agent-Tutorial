import { afterEach, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { workspaceConfigKey } from "../shared/lib/LocalConfig";
import { parseDisplayConfig } from "../features/settings/model/displayConfig";
import { defaultWorkspaceLayout } from "../shared/ui/workspaceLayout";

afterEach(() => vi.restoreAllMocks());

function setup() {
  return render(
    <MemoryRouter initialEntries={["/settings?section=display"]}>
      <App />
    </MemoryRouter>,
  );
}

it("defaults legacy theme to light and rejects invalid values", () => {
  expect(parseDisplayConfig({ showAgent: false, compact: true })).toEqual({
    showAgent: false,
    compact: true,
    theme: "light",
    layout: defaultWorkspaceLayout,
  });
  expect(() =>
    parseDisplayConfig({ showAgent: true, compact: false, theme: null }),
  ).toThrow();
  expect(() =>
    parseDisplayConfig({ showAgent: true, compact: false, theme: "auto" }),
  ).toThrow();
});

it("shares theme between the topbar and settings and restores it after remount", async () => {
  const user = userEvent.setup();
  const view = setup();
  await screen.findByRole("heading", { name: "工作台显示" });
  const switches = screen.getAllByRole("group", { name: "界面主题" });
  await user.click(within(switches[0]).getByRole("button", { name: "深色" }));
  expect(
    within(switches[1]).getByRole("button", { name: "深色" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  expect(
    JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.display.theme,
  ).toBe("dark");
  view.unmount();
  setup();
  expect(document.documentElement).toHaveAttribute("data-theme", "dark");
  await user.click(await screen.findByRole("button", { name: "恢复默认显示" }));
  expect(document.documentElement).toHaveAttribute("data-theme", "light");
});

it("retains the last theme and reports a failed save", async () => {
  const user = userEvent.setup();
  setup();
  await screen.findByRole("heading", { name: "工作台显示" });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await user.click(
    within(screen.getAllByRole("group", { name: "界面主题" })[0]).getByRole(
      "button",
      { name: "深色" },
    ),
  );
  expect(document.documentElement).toHaveAttribute("data-theme", "light");
  expect(screen.getByRole("alert")).toHaveTextContent("保存失败");
});
