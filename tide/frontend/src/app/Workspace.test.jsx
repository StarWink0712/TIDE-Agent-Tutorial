import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { workspaceConfigKey } from "../shared/lib/LocalConfig";
import { exportBackup, workspaceDefaults } from "./workspaceConfig";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period }) => (
    <div role="img" aria-label={`${contract.name} ${period}图表`} />
  ),
}));
afterEach(() => vi.restoreAllMocks());
const copper = "SHFE.cu2701",
  gold = "SHFE.au2702";
function setup(path = "/") {
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  return { ...view, user: userEvent.setup() };
}
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
function backupFile(text) {
  const file = new File([text], "workspace.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => text });
  return file;
}
async function newGroup(user, name) {
  await user.click(screen.getByRole("button", { name: "新建分组" }));
  await user.type(screen.getByLabelText("分组名称"), name);
  await user.click(screen.getByRole("button", { name: "保存分组" }));
}

it("shares custom groups and manual order across routes and reloads", async () => {
  const { user, unmount } = setup();
  await user.click(
    await screen.findByRole("button", { name: "管理自选", exact: true }),
  );
  await newGroup(user, "金属观察");
  await user.click(screen.getByRole("button", { name: "添加 沪铜 cu2701" }));
  await user.click(screen.getByRole("button", { name: "添加 沪金 au2702" }));
  await user.click(screen.getByRole("button", { name: "上移 au2702" }));
  expect(
    JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.market
      .groups[0].symbols,
  ).toEqual([gold, copper]);
  const chosen = screen.getByRole("region", { name: "已选合约" });
  const source = within(chosen)
    .getByText("沪铜")
    .closest(".market-favorite-row");
  const target = within(chosen)
    .getByText("沪金")
    .closest(".market-favorite-row");
  fireEvent.drop(target, { dataTransfer: { getData: () => copper } });
  expect(source).toBeInTheDocument();
  expect(
    JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.market
      .groups[0].symbols,
  ).toEqual([copper, gold]);
  await user.click(screen.getByRole("button", { name: "完成" }));
  await user.click(screen.getByRole("button", { name: /^我的自选/ }));
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent("沪铜");
  await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
  await user.click(await screen.findByLabelText("图表指标"));
  await screen.findByRole("img", { name: "沪铜 日K图表" });
  expect(screen.getByLabelText("自选分组")).toHaveDisplayValue("金属观察");
  const list = document.querySelector(".watchlist-items");
  const before = list.textContent;
  await user.click(
    within(document.querySelector(".watchlist")).getByRole("button", {
      name: "涨跌幅",
    }),
  );
  await user.click(
    within(document.querySelector(".watchlist")).getByRole("button", {
      name: "涨跌幅",
    }),
  );
  expect(list.textContent).toBe(before);
  unmount();
  const second = setup("/market/SHFE.cu2701");
  await screen.findByRole("img", { name: "沪铜 日K图表" });
  await second.user.selectOptions(
    screen.getByLabelText("自选分组"),
    JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.market
      .groups[0].id,
  );
  expect(document.querySelector(".watchlist-items").textContent).toBe(before);
});

it("renames and deletes a group without removing its favorites", async () => {
  const { user } = setup();
  await user.click(
    await screen.findByRole("button", { name: "管理自选", exact: true }),
  );
  await newGroup(user, "金属");
  await user.click(screen.getByRole("button", { name: "添加 沪铜 cu2701" }));
  await user.click(screen.getByRole("button", { name: "重命名" }));
  await user.clear(screen.getByLabelText("分组名称"));
  await user.type(screen.getByLabelText("分组名称"), "观察清单");
  await user.click(screen.getByRole("button", { name: "保存分组" }));
  expect(screen.getByRole("heading", { name: /观察清单/ })).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "删除分组", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认删除分组" }));
  const market = JSON.parse(localStorage.getItem(workspaceConfigKey)).sections
    .market;
  expect(market.groups).toEqual([]);
  expect(market.favorites).toContain(copper);
});

it("persists visible columns, their order, display preferences and indicator settings", async () => {
  const { user, unmount } = setup();
  await user.click(await screen.findByRole("button", { name: "列设置" }));
  await user.click(
    screen.getByRole("checkbox", { name: "最新价", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "上移列 持仓量" }));
  await user.click(screen.getByRole("button", { name: "应用列设置" }));
  expect(
    screen.queryByRole("columnheader", { name: "最新价" }),
  ).not.toBeInTheDocument();
  const headers = screen
    .getAllByRole("columnheader")
    .map((item) => item.textContent);
  expect(headers.indexOf("持仓量")).toBeLessThan(headers.indexOf("成交量"));
  await user.click(nav().getByRole("link", { name: "设置", exact: true }));
  await user.click(await screen.findByRole("tab", { name: "显示偏好" }));
  await user.click(screen.getByRole("switch", { name: "紧凑列表" }));
  await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
  await user.click(
    await screen.findByRole("button", { name: "RSI", exact: true }),
  );
  unmount();
  setup("/market/SHFE.cu2701");
  await user.click(await screen.findByLabelText("图表指标"));
  expect(
    await screen.findByRole("button", { name: "RSI", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(document.querySelector(".app-shell")).toHaveClass("compact");
});

it("saves a named comparison and restores its contracts and scope after reload", async () => {
  const { user, unmount } = setup();
  await user.click(
    await screen.findByRole("checkbox", { name: "加入对比 沪铜 cu2701" }),
  );
  await user.click(
    screen.getByRole("checkbox", { name: "加入对比 沪金 au2702" }),
  );
  await user.click(
    screen.getByRole("button", { name: "对比分析", exact: true }),
  );
  await user.selectOptions(screen.getByLabelText("对比周期"), "周K");
  await user.selectOptions(screen.getByLabelText("对比样本范围"), "60");
  await user.click(screen.getByRole("button", { name: "保存新组合" }));
  await user.type(screen.getByLabelText("组合名称"), "金属走势");
  await user.click(
    screen.getByRole("button", { name: "保存组合", exact: true }),
  );
  expect(screen.getByRole("status")).toHaveTextContent("组合已保存");
  unmount();
  const second = setup("/assistant?task=compare");
  await second.user.selectOptions(
    await screen.findByLabelText("已保存对比组合"),
    screen.getByRole("option", { name: "金属走势" }),
  );
  await second.user.click(screen.getByRole("button", { name: "加载组合" }));
  expect(
    screen.getByRole("checkbox", { name: "对比 沪铜 cu2701" }),
  ).toBeChecked();
  expect(screen.getByLabelText("对比周期")).toHaveValue("周K");
  expect(screen.getByLabelText("对比样本范围")).toHaveValue("60");
});

it("previews imported settings and explicitly skips unknown contracts", async () => {
  const { user } = setup("/settings?section=workspace");
  const config = workspaceDefaults([copper, "UNKNOWN"]);
  config.market.groups = [
    { id: "imported", name: "导入分组", symbols: [copper, "UNKNOWN"] },
  ];
  config.display.compact = true;
  await user.upload(
    await screen.findByLabelText("导入工作区配置"),
    backupFile(exportBackup(config)),
  );
  const confirm = await screen.findByRole("button", { name: "确认替换配置" });
  expect(confirm).toBeDisabled();
  expect(localStorage.getItem(workspaceConfigKey)).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: /跳过这些合约/ }));
  await user.click(confirm);
  expect(screen.getByRole("status")).toHaveTextContent("配置已导入");
  const restored = JSON.parse(
    localStorage.getItem(workspaceConfigKey),
  ).sections;
  expect(restored.market.favorites).toEqual([copper]);
  expect(restored.market.groups[0].symbols).toEqual([copper]);
  expect(document.querySelector(".app-shell")).toHaveClass("compact");
});

it("does not apply cancelled or malformed imports", async () => {
  const { user } = setup("/settings?section=workspace");
  await user.upload(
    await screen.findByLabelText("导入工作区配置"),
    backupFile(exportBackup(workspaceDefaults([copper]))),
  );
  await user.click(await screen.findByRole("button", { name: "取消导入配置" }));
  expect(localStorage.getItem(workspaceConfigKey)).toBeNull();
  await user.upload(
    screen.getByLabelText("导入工作区配置"),
    backupFile("{ broken"),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("JSON");
  expect(localStorage.getItem(workspaceConfigKey)).toBeNull();
});

it("keeps all current sections when a storage write fails", async () => {
  const original = workspaceDefaults([copper]);
  localStorage.setItem(workspaceConfigKey, exportBackup(original));
  const { user } = setup("/settings?section=workspace");
  await user.upload(
    await screen.findByLabelText("导入工作区配置"),
    backupFile(
      exportBackup({
        ...workspaceDefaults([gold]),
        display: { showAgent: false, compact: true },
      }),
    ),
  );
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await user.click(await screen.findByRole("button", { name: "确认替换配置" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("保存失败");
  expect(JSON.parse(localStorage.getItem(workspaceConfigKey)).sections).toEqual(
    original,
  );
  expect(document.querySelector(".app-shell")).not.toHaveClass("compact");
});

it("does not overwrite damaged stored configuration before explicit recovery", async () => {
  localStorage.setItem(workspaceConfigKey, "broken");
  const { user } = setup("/settings?section=workspace");
  await screen.findByRole("heading", { name: "你的工作区" });
  expect(localStorage.getItem(workspaceConfigKey)).toBe("broken");
  await user.click(screen.getByRole("button", { name: "恢复全部默认设置" }));
  await user.click(screen.getByRole("button", { name: "确认恢复" }));
  expect(
    JSON.parse(localStorage.getItem(workspaceConfigKey)).schemaVersion,
  ).toBe(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("only removes membership from the selected group and prevents duplicate group names", async () => {
  const config = workspaceDefaults([copper, gold]);
  config.market.groups = [
    { id: "first", name: "金属", symbols: [copper, gold] },
    { id: "second", name: "日常观察", symbols: [copper] },
  ];
  localStorage.setItem(workspaceConfigKey, exportBackup(config));
  const { user } = setup();
  await user.click(
    await screen.findByRole("button", { name: "管理自选", exact: true }),
  );
  const groups = within(screen.getByLabelText("自选分组列表"));
  await user.click(groups.getByRole("button", { name: /金属/ }));
  await user.click(screen.getByRole("button", { name: "移除 沪铜 cu2701" }));
  let saved = JSON.parse(localStorage.getItem(workspaceConfigKey)).sections
    .market;
  expect(saved.favorites).toContain(copper);
  expect(saved.groups[0].symbols).not.toContain(copper);
  expect(saved.groups[1].symbols).toContain(copper);
  await newGroup(user, "金属");
  expect(screen.getByRole("alert")).toHaveTextContent("不重复");
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
  await user.click(groups.getByRole("button", { name: "未分组", exact: true }));
  await user.click(screen.getByRole("button", { name: "添加 沪铜 cu2701" }));
  saved = JSON.parse(localStorage.getItem(workspaceConfigKey)).sections.market;
  expect(saved.favorites).toContain(copper);
  expect(saved.groups.every((group) => !group.symbols.includes(copper))).toBe(
    true,
  );
});

it("keeps one numeric column visible and resets only the selected category", async () => {
  const config = workspaceDefaults([copper, gold]);
  config.display.compact = true;
  localStorage.setItem(workspaceConfigKey, exportBackup(config));
  const { user } = setup();
  await user.click(await screen.findByRole("button", { name: "列设置" }));
  const boxes = within(screen.getByRole("dialog")).getAllByRole("checkbox");
  for (const box of boxes.slice(1)) await user.click(box);
  expect(boxes[0]).toBeDisabled();
  expect(boxes[0]).toBeChecked();
  await user.click(screen.getByRole("button", { name: "应用列设置" }));
  await user.click(nav().getByRole("link", { name: "设置", exact: true }));
  await user.click(await screen.findByRole("tab", { name: "工作区与备份" }));
  const row = screen
    .getByText("报价表列", { exact: true })
    .closest(".settings-workspace-sections > div");
  await user.click(within(row).getByRole("button", { name: "恢复默认" }));
  await user.click(screen.getByRole("button", { name: "确认恢复" }));
  const saved = JSON.parse(localStorage.getItem(workspaceConfigKey)).sections;
  expect(saved.market.columns.every((column) => column.visible)).toBe(true);
  expect(saved.market.favorites).toEqual([copper, gold]);
  expect(saved.display.compact).toBe(true);
});
