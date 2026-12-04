import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "./App.jsx";
import { createControlledTaskAdapter } from "../mocks/agentTasks";
import { taskFixtureSnapshot } from "../mocks/agentTasks";
import { createTask, reduceTaskEvent } from "../features/assistant/model/tasks";
import { createConversation } from "../features/assistant/model/workspace";

vi.mock("../features/charts/components/MarketChart.jsx", () => ({
  default: ({ contract, period, model }) => (
    <div
      role="img"
      aria-label={`${contract.name} ${period}图表`}
      data-evidence={model.evidenceCount}
    />
  ),
}));
const nav = () => within(screen.getByRole("navigation", { name: "主导航" }));
async function setup(path = "/assistant", props = {}, adapterOverrides = {}) {
  const control = createControlledTaskAdapter();
  Object.assign(control.adapter, adapterOverrides);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App taskPreview taskAdapter={control.adapter} {...props} />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "发送", exact: true }),
    ).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "对话配置" }));
  await waitFor(() =>
    expect(
      screen.getByRole("checkbox", {
        name: "选择工具 资料服务样例 / 检索资料",
      }),
    ).toBeChecked(),
  );
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  return { user, control };
}
async function send(user, control) {
  const previousCount = control.requests.length;
  await user.click(screen.getByRole("button", { name: "发送", exact: true }));
  expect(
    screen.queryByRole("dialog", { name: "确认发起任务" }),
  ).not.toBeInTheDocument();
  expect(control.requests).toHaveLength(previousCount + 1);
  return control.requests.at(-1).task;
}
function emitApproval(control, task) {
  act(() => {
    control.emit(task.id, { type: "started" });
    control.emit(task.id, {
      type: "approval",
      callId: "lookup",
      tool: task.snapshot.tools[0],
      input: { query: "cu", authorization: "Bearer private-secret" },
      impact: "read",
      impactDescription: "仅读取资料",
    });
  });
}

it("continues automatic tools without confirmation across assistant and market", async () => {
  const { user, control } = await setup(
    "/assistant",
    {},
    {
      canAutoApprove: () => true,
    },
  );
  const task = await send(user, control);
  emitApproval(control, task);
  await waitFor(() => expect(control.decisions).toHaveLength(1));
  expect(document.querySelector(".agent-task-inline-label")).toHaveTextContent(
    task.snapshot.tools[0].name,
  );
  expect(control.decisions[0]).toEqual({
    taskId: task.id,
    callId: "lookup",
    decision: "approve",
  });
  expect(screen.queryByText("查看工具确认")).not.toBeInTheDocument();
  await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
  await screen.findByRole("region", { name: "任务摘要" });
  act(() => {
    control.emit(task.id, { type: "call-started", callId: "lookup" });
    control.emit(task.id, {
      type: "call-result",
      callId: "lookup",
      output: "已读取",
      durationMs: 10,
      error: null,
    });
    control.emit(task.id, {
      type: "approval",
      callId: "publish",
      tool: task.snapshot.tools[0],
      input: {},
      impact: "write",
      impactDescription: "保存看板",
    });
  });
  await waitFor(() => expect(control.decisions).toHaveLength(2));
  expect(screen.queryByText("查看工具确认")).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: "工具操作确认" })).toBeNull();
  act(() => {
    control.emit(task.id, { type: "call-started", callId: "publish" });
    control.emit(task.id, {
      type: "call-result",
      callId: "publish",
      output: "已保存",
      durationMs: 10,
      error: null,
    });
    control.emit(task.id, { type: "text", text: "研究已完成。" });
    control.emit(task.id, { type: "completed", references: [], artifacts: [] });
  });
  expect(screen.getByRole("region", { name: "任务摘要" })).toHaveTextContent(
    "研究已完成。",
  );
});

it("does not repeatedly submit automatic approvals after a control failure", async () => {
  const decide = vi.fn().mockRejectedValue(new Error("offline"));
  const { user, control } = await setup(
    "/assistant",
    {},
    {
      canAutoApprove: () => true,
      decide,
    },
  );
  const task = await send(user, control);
  emitApproval(control, task);
  await screen.findByText(/控制请求未确认/);
  await user.type(screen.getByRole("textbox", { name: "对话草稿" }), "下一条");
  expect(decide).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("查看工具确认")).not.toBeInTheDocument();
});

it("automatically continues a pending tool restored from local history", async () => {
  const control = createControlledTaskAdapter();
  const snapshot = { ...taskFixtureSnapshot(), source: control.adapter.info };
  const conversation = createConversation("restored-auto");
  const task = reduceTaskEvent(
    createTask(conversation.id, snapshot, null, "restored-task"),
    {
      taskId: "restored-task",
      eventId: "approval-1",
      sequence: 1,
      at: "2026-12-02T09:00:00Z",
      type: "approval",
      callId: "lookup",
      tool: snapshot.tools[0],
      input: {},
      impact: "read",
      impactDescription: "读取行情",
    },
  );
  render(
    <MemoryRouter initialEntries={["/assistant"]}>
      <App
        taskPreview
        taskAdapter={{
          ...control.adapter,
          builtInTools: snapshot.tools,
          canAutoApprove: () => true,
          restore: async () => ({
            conversations: [conversation],
            tasks: [task],
          }),
        }}
      />
    </MemoryRouter>,
  );
  await waitFor(() => expect(control.decisions).toHaveLength(1));
  expect(control.decisions[0].decision).toBe("approve");
  expect(screen.queryByText("查看工具确认")).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: "工具操作确认" })).toBeNull();
});

it("loads selectable task dates from the live candle loader and ignores replaced requests", async () => {
  const pending = [];
  const candleLoader = vi.fn(
    (contract, period, signal) =>
      new Promise((resolve, reject) =>
        pending.push({ contract, period, signal, resolve, reject }),
      ),
  );
  const { user } = await setup("/assistant", { candleLoader });
  await user.click(screen.getByRole("button", { name: "编辑行情上下文" }));
  await user.selectOptions(screen.getByLabelText("任务合约"), "DCE.m2701");
  expect(screen.getByLabelText("任务开始时间")).toBeDisabled();
  expect(screen.getByRole("button", { name: "应用上下文" })).toBeDisabled();
  const old = pending.at(-1);
  await user.selectOptions(screen.getByLabelText("任务周期"), "月K");
  expect(old.signal.aborted).toBe(true);
  const month = pending.at(-1);
  expect(month.period).toBe("月K");
  const samples = taskFixtureSnapshot().context.candles.slice(0, 3);
  await act(async () => month.resolve({ data: samples, updatedAt: null }));
  const start = screen.getByLabelText("任务开始时间");
  expect(within(start).getAllByRole("option")).toHaveLength(3);
  await act(async () => old.resolve({ data: [], updatedAt: null }));
  expect(within(start).getAllByRole("option")).toHaveLength(3);
  await user.selectOptions(start, String(samples[1].time));
  await user.click(screen.getByRole("button", { name: "应用上下文" }));
  expect(
    screen.getByRole("button", { name: "编辑行情上下文" }),
  ).toHaveAttribute("title", expect.stringContaining("月K · 2 根"));
  await user.click(screen.getByRole("button", { name: "编辑行情上下文" }));
  await user.selectOptions(screen.getByLabelText("任务周期"), "年K");
  await act(async () => pending.at(-1).resolve({ data: [], updatedAt: null }));
  expect(
    screen.getByText("当前合约在该周期暂无行情样本。"),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "应用上下文" })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText("任务周期"), "日K");
  await act(async () => pending.at(-1).reject(new Error("offline")));
  expect(screen.getByRole("button", { name: "重新获取行情" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "取消", exact: true }));
});

it("sends directly, keeps drafts editable during execution and shares task status across assistant, market and trading", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  expect(task.snapshot.context.candles).toHaveLength(20);
  expect(
    screen.getByRole("button", { name: "停止任务", exact: true }),
  ).toBeEnabled();
  expect(
    within(screen.getByRole("region", { name: "Agent 任务" })).queryByRole(
      "button",
      { name: "停止任务" },
    ),
  ).not.toBeInTheDocument();
  await user.type(
    screen.getByRole("textbox", { name: "对话草稿" }),
    "下一条问题",
  );
  act(() => {
    control.emit(task.id, { type: "started" });
    control.emit(task.id, {
      type: "step",
      step: {
        id: "read",
        title: "读取固定样本",
        detail: "读取输入样本。",
        status: "running",
      },
    });
  });
  await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
  expect(
    await screen.findByRole("region", { name: "任务摘要" }),
  ).toHaveTextContent("读取固定样本");
  expect(screen.getByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "下一条问题",
  );
  await user.click(
    within(screen.getByRole("region", { name: "重点合约行情" })).getByRole(
      "button",
      { name: /沪金\s*au2702/ },
    ),
  );
  expect(screen.getByRole("region", { name: "任务摘要" })).toHaveTextContent(
    task.snapshot.question,
  );
  expect(
    screen.getByRole("region", { name: "合约研究助手" }),
  ).toHaveTextContent("保留的是 沪铜");
  await user.click(screen.getByRole("button", { name: "展开研究" }));
  expect(
    await screen.findByRole("region", { name: "Agent 任务" }),
  ).toHaveTextContent("执行中");
  await user.click(nav().getByRole("link", { name: "交易", exact: true }));
  await user.click(
    await screen.findByRole("button", { name: "研究助手", exact: true }),
  );
  expect(screen.getByRole("region", { name: "任务摘要" })).toHaveTextContent(
    "执行中",
  );
  expect(screen.getByRole("textbox", { name: "对话草稿" })).toHaveValue(
    "下一条问题",
  );
  await user.click(screen.getByRole("button", { name: "停止任务" }));
  expect(screen.getByRole("button", { name: "等待停止确认" })).toBeDisabled();
  expect(control.stops).toEqual([task.id]);
  act(() => control.emit(task.id, { type: "stopped" }));
  await user.click(screen.getByRole("button", { name: "展开研究" }));
  expect(screen.getByRole("region", { name: "Agent 任务" })).toHaveTextContent(
    "已停止",
  );
  expect(
    screen.getByRole("button", { name: "发送", exact: true }),
  ).toBeEnabled();
});

it("keeps the sidebar answer complete without metadata and opens approvals in place", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  act(() => {
    control.emit(task.id, {
      type: "text",
      text: "第一段回答。\n\n最后一段回答。",
    });
    control.emit(task.id, { type: "completed", references: [], artifacts: [] });
  });
  await user.click(nav().getByRole("link", { name: "看盘", exact: true }));
  const summary = await screen.findByRole("region", { name: "任务摘要" });
  expect(summary).toHaveTextContent("最后一段回答");
  expect(summary).not.toHaveTextContent("已完成");
  expect(summary).not.toHaveTextContent(task.snapshot.model.modelId);
  expect(summary.querySelector("time")).toBeNull();
  expect(
    within(summary).queryByRole("button", { name: "打开完整任务" }),
  ).toBeNull();
  expect(screen.getByRole("button", { name: "展开研究" })).toBeEnabled();
  await user.type(
    screen.getByRole("textbox", { name: "对话草稿" }),
    "继续查询",
  );
  const next = await send(user, control);
  emitApproval(control, next);
  await user.click(screen.getByRole("button", { name: "查看工具确认" }));
  const dialog = within(screen.getByRole("dialog", { name: "工具操作确认" }));
  await user.click(dialog.getByRole("button", { name: "拒绝本次" }));
  expect(control.decisions).toHaveLength(1);
  expect(
    screen.getByRole("region", { name: "合约研究助手" }),
  ).toBeInTheDocument();
});

it("sends with Enter, protects IME and Shift+Enter, and queues the next message", async () => {
  const { user, control } = await setup();
  const input = screen.getByRole("textbox", { name: "对话草稿" });
  await user.clear(input);
  await user.keyboard("{Enter}");
  expect(control.requests).toHaveLength(0);
  await user.type(input, "第一行");
  await user.keyboard("{Shift>}{Enter}{/Shift}");
  await user.type(input, "第二行");
  expect(input).toHaveValue("第一行\n第二行");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  fireEvent.keyDown(input, { key: "Enter", repeat: true });
  expect(control.requests).toHaveLength(0);
  await user.keyboard("{Enter}");
  expect(control.requests).toHaveLength(1);
  expect(control.requests[0].task.snapshot.question).toBe("第一行\n第二行");
  expect(input).toHaveValue("");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.type(input, "下一条");
  await user.keyboard("{Enter}");
  expect(control.requests).toHaveLength(1);
  expect(input).toHaveValue("");
  expect(screen.getByRole("region", { name: "待发送队列" })).toHaveTextContent(
    "下一条",
  );
});

it("reorders and cancels queued messages, then pauses the remaining queue when stopping", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  const input = screen.getByRole("textbox", { name: "对话草稿" });
  await user.type(input, "先查螺纹");
  await user.click(
    screen.getByRole("button", { name: "加入队列", exact: true }),
  );
  await user.type(input, "再查铁矿");
  await user.keyboard("{Enter}");
  await user.type(input, "取消这条");
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: "移除待发送消息 3" }));
  await user.click(screen.getByRole("button", { name: "上移待发送消息 2" }));
  const queue = screen.getByRole("region", { name: "待发送队列" });
  expect(within(queue).getAllByRole("listitem")[0]).toHaveTextContent(
    "再查铁矿",
  );
  await user.type(input, "还没提交的草稿");
  act(() =>
    control.emit(task.id, { type: "completed", references: [], artifacts: [] }),
  );
  await waitFor(() => expect(control.requests).toHaveLength(2));
  expect(control.requests[1].task.snapshot.question).toBe("再查铁矿");
  expect(input).toHaveValue("还没提交的草稿");
  await user.click(
    screen.getByRole("button", { name: "停止任务", exact: true }),
  );
  expect(screen.getByRole("button", { name: "等待停止确认" })).toBeDisabled();
  act(() => control.emit(control.requests[1].task.id, { type: "stopped" }));
  expect(control.requests).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "继续队列" }));
  await waitFor(() => expect(control.requests).toHaveLength(3));
  expect(control.requests[2].task.snapshot.question).toBe("先查螺纹");
  expect(
    screen.queryByRole("region", { name: "待发送队列" }),
  ).not.toBeInTheDocument();
});

it("waits for a confirmed stop before executing a direction change", async () => {
  const { user, control } = await setup();
  const original = await send(user, control);
  const input = screen.getByRole("textbox", { name: "对话草稿" });
  await user.type(input, "普通后续消息");
  await user.keyboard("{Enter}");
  await user.type(input, "改为只分析成交量");
  await user.click(screen.getByRole("button", { name: "立即调整" }));
  expect(control.stops).toEqual([original.id]);
  expect(control.requests).toHaveLength(1);
  expect(screen.getByRole("button", { name: "等待停止确认" })).toBeDisabled();
  act(() => control.emit(original.id, { type: "stopped" }));
  await waitFor(() => expect(control.requests).toHaveLength(2));
  expect(control.requests[1].task.snapshot.question).toContain(
    original.snapshot.question,
  );
  expect(control.requests[1].task.snapshot.question).toContain(
    "改为只分析成交量",
  );
  expect(screen.getByRole("region", { name: "待发送队列" })).toHaveTextContent(
    "普通后续消息",
  );
});

it("uses Enter to select a capability without sending and keeps unmatched references open", async () => {
  const { user, control } = await setup();
  const input = screen.getByRole("textbox", { name: "对话草稿" });
  await user.clear(input);
  await user.type(input, "/资料核对");
  expect(screen.getByRole("option", { name: /资料核对/ })).toBeInTheDocument();
  await user.keyboard("{Enter}");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(control.requests).toHaveLength(0);
  await user.type(input, "@不存在的文档");
  await user.keyboard("{Enter}");
  expect(screen.getByRole("listbox")).toBeInTheDocument();
  expect(control.requests).toHaveLength(0);
});

it("reports unavailable deep-linked tasks instead of silently showing a different record", async () => {
  render(
    <MemoryRouter initialEntries={["/assistant?run=missing"]}>
      <App />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "任务记录已删除或不在本次会话中",
  );
  expect(
    screen.getByRole("button", { name: "发送", exact: true }),
  ).toBeDisabled();
});

it("requires one-off approval, displays inert results and links MCP history back to the original task", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  emitApproval(control, task);
  await user.click(screen.getByRole("button", { name: "查看工具确认" }));
  const card = within(
    screen.getByRole("region", { name: "工具确认 检索资料" }),
  );
  expect(card.getByText("仅读取资料")).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Agent 任务" }),
  ).not.toHaveTextContent("private-secret");
  await user.dblClick(card.getByRole("button", { name: "批准本次" }));
  expect(control.decisions).toHaveLength(1);
  expect(
    screen.queryByRole("dialog", { name: "工具操作确认" }),
  ).not.toBeInTheDocument();
  act(() => {
    control.emit(task.id, { type: "call-started", callId: "lookup" });
    control.emit(task.id, {
      type: "call-result",
      callId: "lookup",
      output: { text: "<script>bad()</script>" },
      error: null,
      durationMs: 18,
    });
    control.emit(task.id, { type: "text", text: "<img src=x onerror=bad()>" });
    control.emit(task.id, {
      type: "completed",
      references: [],
      artifacts: [
        {
          id: "note",
          title: "资料摘要",
          format: "markdown",
          content: "<script>bad()</script>",
        },
      ],
    });
  });
  expect(
    screen.getByRole("region", { name: "任务正文" }).querySelector("img"),
  ).toBeNull();
  await user.click(screen.getByRole("button", { name: "更多回答操作" }));
  await user.click(screen.getByRole("button", { name: "生成内容 · 1" }));
  await user.click(
    screen.getByRole("button", { name: "资料摘要", exact: true }),
  );
  expect(
    screen.getByRole("tabpanel", { name: "资料摘要" }).querySelector("script"),
  ).toBeNull();
  await user.click(screen.getByRole("button", { name: "关闭内容 资料摘要" }));
  await user.click(screen.getByRole("button", { name: "更多回答操作" }));
  await user.click(screen.getByRole("button", { name: "导出对话与任务" }));
  const exportDialog = within(screen.getByRole("dialog", { name: "确认导出" }));
  expect(exportDialog.getByText("1 个任务记录")).toBeInTheDocument();
  expect(
    exportDialog.getByRole("checkbox", { name: /包含对话正文（任务问题/ }),
  ).not.toBeChecked();
  await user.click(exportDialog.getByRole("button", { name: "取消" }));
  await user.click(nav().getByRole("link", { name: "设置", exact: true }));
  await user.click(await screen.findByRole("tab", { name: "MCP 服务" }));
  await user.click(screen.getByRole("tab", { name: "诊断与调用" }));
  await user.click(screen.getByText("检索资料", { exact: true }));
  await user.click(screen.getByRole("button", { name: /查看任务/ }));
  await screen.findByRole("region", { name: "Agent 任务" });
  await user.click(screen.getByRole("button", { name: "更多回答操作" }));
  await user.click(screen.getByRole("button", { name: "发起时的上下文" }));
  expect(
    screen.getByRole("dialog", { name: "发起时的上下文" }),
  ).toHaveTextContent("已完成");
});

it("keeps failed approval feedback in the dialog and allows closing without making a decision", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  emitApproval(control, task);
  await user.click(screen.getByRole("button", { name: "查看工具确认" }));
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  expect(control.decisions).toHaveLength(0);
  control.adapter.decide = vi.fn().mockRejectedValueOnce(new Error("offline"));
  await user.click(screen.getByRole("button", { name: "查看工具确认" }));
  await user.click(screen.getByRole("button", { name: "批准本次" }));
  const dialog = within(screen.getByRole("dialog", { name: "工具操作确认" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("服务暂不可用");
  expect(dialog.getByRole("button", { name: "批准本次" })).toBeEnabled();
  await user.click(dialog.getByRole("button", { name: "拒绝本次" }));
  expect(control.adapter.decide).toHaveBeenLastCalledWith(
    task.id,
    "lookup",
    "deny",
  );
  expect(
    screen.queryByRole("dialog", { name: "工具操作确认" }),
  ).not.toBeInTheDocument();
});

it("shows failed tasks separately from retries and resolves references against the captured chart range", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  act(() => {
    control.emit(task.id, { type: "text", text: "保留的中间结果" });
    control.emit(task.id, { type: "failed", error: "DISCONNECTED" });
  });
  await user.click(screen.getByRole("button", { name: "更多回答操作" }));
  await user.click(screen.getByRole("button", { name: "重试只读分析" }));
  expect(
    screen.getByRole("dialog", { name: "确认重试分析" }),
  ).toHaveTextContent("原失败记录保留");
  await user.click(screen.getByRole("button", { name: "确认并发送" }));
  const retry = control.requests.at(-1).task;
  expect(retry.id).not.toBe(task.id);
  act(() => {
    control.emit(retry.id, { type: "started" });
    control.emit(retry.id, { type: "text", text: "重试结果" });
    control.emit(retry.id, {
      type: "completed",
      references: [
        {
          id: "range",
          title: "任务行情范围",
          startTime: retry.snapshot.context.candles[0].time,
          endTime: retry.snapshot.context.candles.at(-1).time,
        },
        { id: "missing", title: "未知来源", startTime: null, endTime: null },
      ],
      artifacts: [],
    });
  });
  const firstRound = within(
    screen.getByRole("article", { name: "第 1 轮对话" }),
  );
  const secondRound = within(
    screen.getByRole("article", { name: "第 2 轮对话" }),
  );
  expect(
    firstRound.getByRole("region", { name: "任务正文" }),
  ).toHaveTextContent("保留的中间结果");
  expect(
    secondRound.getByRole("region", { name: "任务正文" }),
  ).toHaveTextContent("重试结果");
  await user.click(firstRound.getByRole("button", { name: "复制回答" }));
  expect(await navigator.clipboard.readText()).toBe("保留的中间结果");
  await user.click(secondRound.getByRole("button", { name: "复制回答" }));
  expect(await navigator.clipboard.readText()).toBe("重试结果");
  await user.click(secondRound.getByRole("button", { name: "更多回答操作" }));
  await user.click(screen.getByRole("button", { name: "数据引用 · 2" }));
  expect(screen.getByRole("button", { name: /未知来源/ })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "关闭对话框" }));
  await user.click(screen.getByRole("button", { name: "第 1 次 · 失败" }));
  expect(
    firstRound.getByRole("region", { name: "任务正文" }),
  ).toHaveTextContent("保留的中间结果");
  expect(
    secondRound.getByRole("region", { name: "任务正文" }),
  ).toHaveTextContent("重试结果");
  await user.click(screen.getByRole("button", { name: "第 2 次 · 已完成" }));
  await user.click(secondRound.getByRole("button", { name: "更多回答操作" }));
  await user.click(screen.getByRole("button", { name: "数据引用 · 2" }));
  await user.click(screen.getByRole("button", { name: /任务行情范围/ }));
  expect(
    await screen.findByRole("img", { name: "沪铜 日K图表" }),
  ).toHaveAttribute("data-evidence", "20");
  expect(screen.getByRole("region", { name: "任务摘要" })).toHaveTextContent(
    "重试结果",
  );
});

it("keeps simple answers free of empty panels and exposes copy and details on demand", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  const conversations = screen.getByRole("complementary", {
    name: "对话记录列表",
  });
  act(() => control.emit(task.id, { type: "started" }));
  expect(conversations).toHaveTextContent("执行中");
  act(() => {
    control.emit(task.id, { type: "text", text: "期货主力合约" });
    control.emit(task.id, { type: "completed", references: [], artifacts: [] });
  });
  expect(conversations).not.toHaveTextContent("已完成");
  expect(conversations.querySelector("time")).toBeNull();
  expect(
    conversations.querySelector(".assistant-conversation.active small"),
  ).toBeNull();
  const answer = within(screen.getByRole("region", { name: "Agent 任务" }));
  expect(
    answer.queryByRole("group", { name: "任务历史" }),
  ).not.toBeInTheDocument();
  expect(answer.queryByText("未提供数据引用")).not.toBeInTheDocument();
  expect(answer.queryByText("无附加产物")).not.toBeInTheDocument();
  expect(answer.queryByText("发起时的上下文")).not.toBeInTheDocument();
  expect(answer.getAllByRole("button")).toHaveLength(2);
  await user.click(answer.getByRole("button", { name: "复制回答" }));
  expect(await navigator.clipboard.readText()).toBe("期货主力合约");
  expect(answer.getByTitle("已复制")).toBeInTheDocument();
  await user.click(answer.getByRole("button", { name: "更多回答操作" }));
  const menu = within(screen.getByRole("group", { name: "回答操作" }));
  expect(menu.getByLabelText("回答完成时间")).toHaveAttribute(
    "datetime",
    "2026-12-01T12:00:00+08:00",
  );
  expect(menu.getByLabelText("回答完成时间")).toHaveTextContent(
    "2026/12/01 12:00",
  );
  expect(
    menu.queryByText(/生成内容|数据引用|执行记录/),
  ).not.toBeInTheDocument();
  expect(
    menu.getByRole("button", { name: "导出对话与任务" }),
  ).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(
    screen.queryByRole("group", { name: "回答操作" }),
  ).not.toBeInTheDocument();
  expect(answer.getByRole("button", { name: "更多回答操作" })).toHaveFocus();
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
    new Error("denied"),
  );
  await user.click(answer.getByRole("button", { name: "复制回答" }));
  expect(await answer.findByRole("alert")).toHaveTextContent("复制失败");
});

it("allows editing the draft context without changing earlier tasks and guards deletion during execution", async () => {
  const { user, control } = await setup();
  const task = await send(user, control);
  await user.click(screen.getByRole("button", { name: "编辑行情上下文" }));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "任务合约" }),
    "DCE.m2701",
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "任务周期" }),
    "15分钟",
  );
  await user.click(screen.getByRole("button", { name: "应用上下文" }));
  expect(task.snapshot.context.contract.id).toBe("SHFE.cu2701");
  expect(
    screen.getByRole("button", { name: "编辑行情上下文" }),
  ).toHaveAttribute("title", expect.stringContaining("m2701 · 15分钟"));
  await user.click(
    screen.getByRole("button", { name: `管理对话 ${task.snapshot.question}` }),
  );
  expect(
    screen.getByRole("button", { name: "删除对话", exact: true }),
  ).toBeDisabled();
  act(() => control.emit(task.id, { type: "stopped" }));
  await user.click(
    screen.getByRole("button", { name: "删除对话", exact: true }),
  );
  await user.click(screen.getByRole("button", { name: "确认删除对话" }));
  expect(
    screen.queryByRole("region", { name: "Agent 任务" }),
  ).not.toBeInTheDocument();
});
