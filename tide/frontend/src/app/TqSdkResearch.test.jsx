import { expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { mockMarketData } from "../mocks/marketDataSource";
import { createConversation } from "../features/assistant/model/workspace";
import { allResearchTasks } from "../features/market/model/researchTasks";
import {
  tqsdkResearchTasks,
  buildTqSdkResearchPrompt,
} from "../features/market/model/tqsdkResearchTasks";

it("covers every Skill reference topic with unique tool ids and bounded draft prompts", () => {
  expect(new Set(allResearchTasks.map((task) => task.id)).size).toBe(
    allResearchTasks.length,
  );
  const references = new Set(
    tqsdkResearchTasks.flatMap((task) => task.references),
  );
  for (const file of [
    "environment-setup",
    "wait-update-and-update-loop",
    "market-data",
    "account-type-matrix",
    "accounts-and-trading",
    "order-functions-and-position-tools",
    "object-fields",
    "simulation-and-backtest",
    "scenario-and-margin",
    "error-faq",
    "example-map",
  ])
    expect(references.has(`${file}.md`)).toBe(true);
  for (const task of tqsdkResearchTasks) {
    const prompt = buildTqSdkResearchPrompt(
      task,
      "品种".repeat(500),
      "规则".repeat(1600),
    );
    expect(prompt.length).toBeLessThanOrEqual(6000);
    expect(prompt).toContain(
      ["data-download", "backtest"].includes(task.id)
        ? "随应用安装的 Python"
        : "不执行 Python",
    );
    expect(prompt).toContain(task.references[0]);
  }
});

it("prepares a Skill-bound conversation without market connectivity or auto-submitting a task", async () => {
  const skill = {
    id: "tqsdk",
    name: "TqSdk",
    identifier: "tqsdk-trading-and-data",
    description: "量化研究",
    instructions: "使用 TqSdk",
    enabled: true,
    revision: 1,
    source: { kind: "created" },
  };
  const adapter = {
    info: {
      id: "test-agent",
      label: "Agent",
      isSample: false,
      readOnlyAnalysis: true,
    },
    restore: async () => ({
      conversations: [createConversation()],
      tasks: [],
      skills: [skill],
    }),
    start: vi.fn(),
  };
  render(
    <MemoryRouter initialEntries={["/assistant?task=backtest"]}>
      <App
        taskAdapter={adapter}
        marketData={{ ...mockMarketData, contracts: [] }}
      />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.type(
    await screen.findByLabelText("回测要求"),
    "螺纹钢双均线，2025年，初始资金10万",
  );
  await user.click(screen.getByRole("button", { name: "带入对话" }));
  const draft = await screen.findByRole("textbox", { name: "对话草稿" });
  expect(draft.value).toContain("螺纹钢双均线");
  expect(draft.value).toContain("simulation-and-backtest.md");
  expect(
    screen.getByRole("button", { name: "从当前对话移除 TqSdk" }),
  ).toBeInTheDocument();
  expect(adapter.start).not.toHaveBeenCalled();
  await user.clear(draft);
  await user.type(draft, "/下载研究数据");
  await user.click(
    within(screen.getByRole("listbox")).getByRole("option", {
      name: /下载研究数据/,
    }),
  );
  expect(await screen.findByLabelText("下载范围")).toBeInTheDocument();
});

it("searches the grouped tools and requires an enabled Skill before preparing", async () => {
  render(
    <MemoryRouter initialEntries={["/assistant?task=strategy"]}>
      <App />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("策略规则"), "双均线");
  expect(screen.getByRole("button", { name: "带入对话" })).toBeDisabled();
  await user.type(screen.getByLabelText("搜索研究工具"), "保证金");
  const nav = within(screen.getByRole("navigation", { name: "研究任务" }));
  expect(
    nav.getByRole("button", { name: "保证金与风险试算" }),
  ).toBeInTheDocument();
  expect(
    nav.queryByRole("button", { name: "规则转策略" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "前往配置" })).toHaveAttribute(
    "href",
    "/assistant?view=skills",
  );
});

it.each(tqsdkResearchTasks.filter((task) => task.id !== "order-tools"))(
  "prepares $title with its official Skill references without executing it",
  async (task) => {
    const skill = {
      id: "official-tqsdk",
      name: "TqSdk",
      identifier: "tqsdk-trading-and-data",
      description: "量化研究",
      instructions: "使用 TqSdk",
      enabled: true,
      revision: 2,
      source: { kind: "created" },
    };
    const adapter = {
      info: {
        id: "test-agent",
        label: "Agent",
        isSample: false,
        readOnlyAnalysis: true,
      },
      restore: async () => ({
        conversations: [],
        tasks: [],
        skills: [skill],
      }),
      start: vi.fn(),
    };
    render(
      <MemoryRouter initialEntries={[`/assistant?task=${task.id}`]}>
        <App taskAdapter={adapter} />
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(task.subject), "只读研究验收");
    await user.click(screen.getByRole("button", { name: "带入对话" }));
    const draft = await screen.findByRole("textbox", { name: "对话草稿" });
    expect(draft.value).toContain(task.title);
    expect(draft.value).toContain("只读研究验收");
    expect(draft.value).toContain(`交付${task.output}`);
    for (const file of task.references)
      expect(draft.value).toContain(`references/${file}`);
    expect(draft.value).toContain(
      ["data-download", "backtest"].includes(task.id)
        ? "通过现有工具导出数据"
        : "不执行 Python、下载数据或发送交易指令",
    );
    expect(
      screen.getByRole("button", { name: "从当前对话移除 TqSdk" }),
    ).toBeInTheDocument();
    expect(adapter.start).not.toHaveBeenCalled();
  },
);
