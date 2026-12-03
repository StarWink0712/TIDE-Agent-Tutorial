import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { filterPresetsKey } from "../features/market/model/useFilterPresets";
import { workspaceConfigKey } from "../shared/lib/LocalConfig";
import { workspaceDefaults } from "./workspaceConfig";
import { ConfigConflict } from "../shared/lib/configStore";

beforeEach(() => window.localStorage.removeItem(filterPresetsKey));
afterEach(() => window.localStorage.removeItem(filterPresetsKey));
function setup(path = "/", props = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
}
const savedPresets = () =>
  JSON.parse(window.localStorage.getItem(workspaceConfigKey)).sections.market
    .filterPresets;

it("lets users save edited conditions, reuse them in the assistant, rename and delete them across reloads", async () => {
  const user = userEvent.setup();
  let view = setup();
  await user.click(await screen.findByRole("button", { name: "智能筛选" }));
  expect(
    screen.queryByRole("button", { name: "自选里今天上涨且持仓增加的合约" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText(/规则演示|当前为模拟合约池|UI PREVIEW/),
  ).not.toBeInTheDocument();
  await user.type(
    screen.getByRole("textbox", { name: "描述筛选条件" }),
    "自选里今天上涨且持仓增加的合约",
  );
  await user.click(screen.getByRole("button", { name: "解析条件" }));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "持仓方向" }),
    "any",
  );
  await user.type(
    screen.getByRole("spinbutton", { name: "成交量下限" }),
    "10000",
  );
  await user.click(screen.getByRole("button", { name: "保存为常用" }));
  await user.type(
    screen.getByRole("textbox", { name: "常用筛选名称" }),
    "上涨自选",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "保存",
      exact: true,
    }),
  );
  expect(savedPresets()).toHaveLength(1);
  expect(savedPresets()[0].filters.smart).toMatchObject({
    priceDirection: "up",
    positionDirection: "any",
    minVolume: 10000,
  });
  await user.click(screen.getByRole("button", { name: "应用到报价表" }));
  await user.click(screen.getByRole("link", { name: "助手", exact: true }));
  await user.click(
    await screen.findByRole("button", { name: "筛选合约", exact: true }),
  );
  await user.click(
    await screen.findByRole("button", { name: "使用常用筛选 上涨自选" }),
  );
  expect(screen.getByRole("combobox", { name: "持仓方向" })).toHaveValue("any");
  expect(screen.getByRole("spinbutton", { name: "成交量下限" })).toHaveValue(
    10000,
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "价格方向" }),
    "down",
  );
  await user.click(screen.getByRole("button", { name: "保存更改" }));
  await user.clear(screen.getByRole("textbox", { name: "常用筛选名称" }));
  await user.type(
    screen.getByRole("textbox", { name: "常用筛选名称" }),
    "下跌自选",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "保存",
      exact: true,
    }),
  );
  expect(savedPresets()).toHaveLength(1);
  expect(savedPresets()[0].name).toBe("下跌自选");
  expect(savedPresets()[0].filters.smart.priceDirection).toBe("down");
  view.unmount();
  view = setup("/assistant?task=filter");
  expect(
    await screen.findByRole("button", { name: "使用常用筛选 下跌自选" }),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "删除常用筛选 下跌自选" }),
  );
  expect(savedPresets()).toEqual([]);
  view.unmount();
  setup("/assistant?task=filter");
  await screen.findByRole("button", { name: "新建条件" });
  expect(
    screen.queryByRole("button", { name: /^使用常用筛选/ }),
  ).not.toBeInTheDocument();
});

it("supports manually creating conditions and rejects duplicate preset names", async () => {
  const user = userEvent.setup();
  setup("/assistant?task=filter");
  await user.click(await screen.findByRole("button", { name: "新建条件" }));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "智能品种分类" }),
    "金属",
  );
  await user.click(screen.getByRole("button", { name: "保存为常用" }));
  await user.type(
    screen.getByRole("textbox", { name: "常用筛选名称" }),
    "金属观察",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "保存",
      exact: true,
    }),
  );
  await user.click(screen.getByRole("button", { name: "新建条件" }));
  await user.click(screen.getByRole("button", { name: "保存为常用" }));
  await user.type(
    screen.getByRole("textbox", { name: "常用筛选名称" }),
    "金属观察",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "保存",
      exact: true,
    }),
  );
  expect(
    within(screen.getByRole("dialog")).getByRole("alert"),
  ).toHaveTextContent("不重复的名称");
  expect(savedPresets()).toHaveLength(1);
  expect(savedPresets()[0].filters.group).toBe("金属");
});

it("waits for database acknowledgement and keeps a rejected filter edit open", async () => {
  const initial = { schemaVersion: 1, sections: workspaceDefaults([]) };
  const writes = [];
  const adapter = {
    load: vi.fn().mockResolvedValue({ revision: 1, document: initial }),
    save: vi.fn(
      (sections, revision) =>
        new Promise((resolve, reject) =>
          writes.push({ sections, revision, resolve, reject }),
        ),
    ),
  };
  const user = userEvent.setup();
  setup("/assistant?task=filter", { workspaceAdapter: adapter });
  await user.click(await screen.findByRole("button", { name: "新建条件" }));
  await user.click(screen.getByRole("button", { name: "保存为常用" }));
  await user.type(
    screen.getByRole("textbox", { name: "常用筛选名称" }),
    "数据库条件",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "保存",
      exact: true,
    }),
  );
  expect(screen.getByRole("button", { name: "保存中" })).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "使用常用筛选 数据库条件" }),
  ).not.toBeInTheDocument();
  await act(async () =>
    writes[0].resolve({
      revision: 2,
      document: { schemaVersion: 1, sections: writes[0].sections },
    }),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "使用常用筛选 数据库条件" }),
  );
  await user.click(screen.getByRole("button", { name: "保存更改" }));
  await user.clear(screen.getByRole("textbox", { name: "常用筛选名称" }));
  await user.type(
    screen.getByRole("textbox", { name: "常用筛选名称" }),
    "冲突更改",
  );
  await user.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "保存",
      exact: true,
    }),
  );
  await act(async () => writes[1].reject(new ConfigConflict("stale")));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(
    within(screen.getByRole("dialog")).getByRole("alert"),
  ).toHaveTextContent("重新读取");
  expect(
    screen.getByRole("button", { name: "使用常用筛选 数据库条件" }),
  ).toBeInTheDocument();
  expect(localStorage.getItem(filterPresetsKey)).toBeNull();
  expect(localStorage.getItem(workspaceConfigKey)).toBeNull();
});
