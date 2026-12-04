import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "./App.jsx";
import { createControlledTaskAdapter } from "../mocks/agentTasks";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period }) => (
    <div role="img" aria-label={`${contract.name} ${period}图表`} />
  ),
}));

function setup(path = "/", props = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App {...props} />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

it("jumps to contracts and research tools from the global quick switcher", async () => {
  const user = setup("/");
  await screen.findByRole("table");
  await user.keyboard("{Control>}k{/Control}");
  const dialog = within(
    await screen.findByRole("dialog", { name: "快速跳转" }),
  );
  const input = dialog.getByRole("textbox", { name: "搜索合约或研究工具" });
  await user.type(input, "铁矿石");
  await user.keyboard("{Enter}");
  expect(
    await screen.findByRole("img", { name: "铁矿石 日K图表" }),
  ).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "全局快速跳转" }));
  const second = within(
    await screen.findByRole("dialog", { name: "快速跳转" }),
  );
  await user.type(
    second.getByRole("textbox", { name: "搜索合约或研究工具" }),
    "跨期价差",
  );
  await user.click(second.getByRole("option", { name: /跨期价差/ }));
  expect(
    await screen.findByRole("heading", { name: "跨期价差" }),
  ).toBeInTheDocument();
});

it("creates a prefilled watchboard or assistant draft from market comparison selection", async () => {
  const user = setup("/");
  await user.click(
    await screen.findByRole("checkbox", { name: "加入对比 沪铜 cu2701" }),
  );
  await user.click(
    screen.getByRole("checkbox", { name: "加入对比 螺纹钢 rb2701" }),
  );
  await user.click(screen.getByRole("button", { name: "建看板" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "新建看板" }),
  );
  expect(dialog.getByLabelText("已选看板合约")).toHaveTextContent("沪铜");
  expect(dialog.getByLabelText("已选看板合约")).toHaveTextContent("螺纹钢");
  expect(dialog.getByRole("combobox", { name: "合约跟踪方式" })).toHaveValue(
    "fixed",
  );
  expect(dialog.getByRole("checkbox", { name: "沪铜cu2701" })).toBeChecked();
  await user.click(dialog.getByRole("button", { name: "取消", exact: true }));

  await user.click(
    within(screen.getByRole("navigation", { name: "主导航" })).getByRole(
      "link",
      { name: "工作台", exact: true },
    ),
  );
  await user.click(await screen.findByRole("button", { name: "问助手" }));
  expect(await screen.findByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "对比 沪铜(SHFE.cu2701)、螺纹钢(SHFE.rb2701) 的最新走势、涨跌幅和持仓变化，梳理相对强弱和关注点。",
  );
});

it("expands inline execution steps while running and collapses them after completion", async () => {
  const control = createControlledTaskAdapter();
  const user = setup("/assistant", {
    taskPreview: true,
    taskAdapter: control.adapter,
  });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "发送", exact: true }),
    ).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "发送", exact: true }));
  const task = control.requests.at(-1).task;
  act(() => {
    control.emit(task.id, { type: "started" });
    control.emit(task.id, {
      type: "step",
      step: {
        id: "s1",
        title: "读取行情样本",
        detail: "已读取 20 根日K",
        status: "completed",
      },
    });
  });
  const liveDetails = document.querySelector(".agent-task-inline-steps");
  expect(liveDetails).toHaveAttribute("open");
  act(() => {
    control.emit(task.id, { type: "text", text: "沪铜维持震荡。" });
    control.emit(task.id, { type: "completed", references: [], artifacts: [] });
  });
  const doneDetails = document.querySelector(".agent-task-inline-steps");
  expect(doneDetails).not.toHaveAttribute("open");
  expect(doneDetails).toHaveTextContent("已执行 1 个步骤");
});
