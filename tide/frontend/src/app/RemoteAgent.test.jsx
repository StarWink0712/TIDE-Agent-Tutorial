import { expect, it, vi } from "vitest";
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
import App from "./App.jsx";
import { createConversation } from "../features/assistant/model/workspace";
import { createTask, finishTask } from "../features/assistant/model/tasks";
import { taskFixtureSnapshot } from "../mocks/agentTasks";
import { deferred } from "../mocks/connectionScenarios";

it("opens the linked task after delayed history restoration without locking conversation selection", async () => {
  const history = deferred();
  const conversations = ["default-chat", "linked-chat"].map((id) => ({
    ...createConversation(id),
    persisted: true,
    title: id,
  }));
  const task = {
    ...finishTask(
      createTask("linked-chat", taskFixtureSnapshot(), null, "linked-task"),
      "completed",
    ),
    body: "链接指定的历史回答",
  };
  const adapter = {
    info: taskFixtureSnapshot().source,
    restore: vi.fn(() => history.promise),
  };
  render(
    <MemoryRouter initialEntries={["/assistant?run=linked-task"]}>
      <App taskAdapter={adapter} />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Agent 助手" });
  await waitFor(() => expect(adapter.restore).toHaveBeenCalledOnce());
  await act(async () =>
    history.resolve({ conversations, tasks: [task], contents: [] }),
  );
  expect(await screen.findByText(task.body)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "linked-chat", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.queryByText("任务记录已删除或不在本次会话中。"),
  ).not.toBeInTheDocument();
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: /^default-chat/ }));
  expect(screen.getByRole("button", { name: /^default-chat/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.queryByText(task.body)).not.toBeInTheDocument();
});

it("restores every saved round and only removes local history after permanent deletion succeeds", async () => {
  const conversation = {
    ...createConversation("saved-chat"),
    persisted: true,
    title: "已保存对话",
    activeTaskId: "saved-2",
  };
  const tasks = [1, 2].map((round) => ({
    ...finishTask(
      createTask(
        conversation.id,
        { ...taskFixtureSnapshot(), question: `历史问题 ${round}` },
        null,
        `saved-${round}`,
      ),
      "completed",
      `2026-12-02T10:0${round}:00+08:00`,
    ),
    body: `历史回答 ${round}`,
  }));
  let history = { conversations: [conversation], tasks, contents: [] };
  let finishDelete;
  const adapter = {
    info: taskFixtureSnapshot().source,
    restore: vi.fn(async () => history),
    deleteConversation: vi
      .fn()
      .mockRejectedValueOnce(new Error("无法删除本地记录"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishDelete = () => {
              history = { conversations: [], tasks: [], contents: [] };
              resolve();
            };
          }),
      ),
  };
  const app = () => (
    <MemoryRouter initialEntries={["/assistant"]}>
      <App taskAdapter={adapter} />
    </MemoryRouter>
  );
  const mounted = render(app());
  expect(await screen.findAllByRole("article")).toHaveLength(2);
  const user = userEvent.setup();
  for (const round of [1, 2]) {
    const message = within(
      screen.getByRole("article", { name: `第 ${round} 轮对话` }),
    );
    expect(message.getByText(`历史问题 ${round}`)).toBeInTheDocument();
    expect(await message.findByText(`历史回答 ${round}`)).toBeInTheDocument();
    await user.click(message.getByRole("button", { name: "更多回答操作" }));
    expect(screen.getByLabelText("回答完成时间")).toHaveAttribute(
      "datetime",
      tasks[round - 1].endedAt,
    );
    await user.keyboard("{Escape}");
  }
  await user.click(screen.getByRole("button", { name: "管理对话 已保存对话" }));
  await user.click(
    screen.getByRole("button", { name: "删除对话", exact: true }),
  );
  const dialog = within(screen.getByRole("dialog", { name: "删除对话" }));
  expect(dialog.getByText(/本地聊天记录.*无法恢复/)).toBeInTheDocument();
  await user.click(dialog.getByRole("button", { name: "确认删除对话" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "无法删除本地记录",
  );
  expect(screen.getAllByRole("article")).toHaveLength(2);
  await user.click(dialog.getByRole("button", { name: "确认删除对话" }));
  expect(screen.getAllByRole("article")).toHaveLength(2);
  finishDelete();
  await waitFor(() =>
    expect(
      screen.queryByRole("region", { name: "Agent 任务" }),
    ).not.toBeInTheDocument(),
  );
  expect(adapter.deleteConversation).toHaveBeenLastCalledWith("saved-chat");
  mounted.unmount();
  render(app());
  await waitFor(() => expect(adapter.restore).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("已保存对话")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "Agent 任务" }),
  ).not.toBeInTheDocument();
});

it("recovers model loading in the composer and refreshes saved models on focus", async () => {
  const settings = {
    configs: {
      deepseek: {
        endpoint: "https://api.deepseek.com",
        protocol: "OpenAI 兼容",
        modelId: "deepseek-chat",
        apiKey: "",
        enabled: true,
        hasKey: true,
        revision: 3,
      },
    },
    defaultProvider: "deepseek",
  };
  const adapter = {
    load: vi
      .fn()
      .mockRejectedValueOnce(new Error("模型配置读取失败"))
      .mockResolvedValue(settings),
  };
  render(
    <MemoryRouter initialEntries={["/assistant"]}>
      <App modelAdapter={adapter} />
    </MemoryRouter>,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "模型配置读取失败",
  );
  expect(
    screen.queryByRole("combobox", { name: "任务模型" }),
  ).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "重试" }));
  expect(
    await screen.findByRole("option", { name: "deepseek-chat" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "任务模型" })).toHaveValue(
    "deepseek",
  );
  expect(screen.getAllByRole("option")).toHaveLength(1);
  const contextButton = screen.getByRole("button", { name: "编辑行情上下文" });
  expect(contextButton.textContent).toBe("");
  expect(contextButton.closest(".assistant-composer-footer")).not.toBeNull();
  expect(document.querySelector(".agent-task-composer-context")).toBeNull();
  expect(screen.queryByText("模型配置读取失败")).not.toBeInTheDocument();
  adapter.load.mockResolvedValue({
    ...settings,
    configs: {
      deepseek: {
        ...settings.configs.deepseek,
        modelId: "deepseek-reasoner",
        revision: 4,
      },
    },
  });
  fireEvent(window, new Event("focus"));
  await waitFor(() =>
    expect(
      screen.getByRole("option", { name: "deepseek-reasoner" }),
    ).toBeInTheDocument(),
  );
});

it("loads a saved model without returning its key and waits for save confirmation", async () => {
  const config = {
    endpoint: "https://api.deepseek.com",
    protocol: "OpenAI 兼容",
    modelId: "deepseek-chat",
    apiKey: "",
    enabled: true,
    hasKey: true,
    rememberKey: false,
    maxInputTokens: 64000,
    revision: 1,
  };
  const adapter = {
    load: vi.fn(async () => ({
      configs: { deepseek: config },
      defaultProvider: "deepseek",
    })),
    save: vi.fn(async (_id, value) => ({
      configs: { deepseek: { ...value, apiKey: "", revision: 2 } },
      defaultProvider: "deepseek",
    })),
  };
  render(
    <MemoryRouter initialEntries={["/settings?provider=deepseek"]}>
      <App modelAdapter={adapter} />
    </MemoryRouter>,
  );
  expect(await screen.findByDisplayValue("deepseek-chat")).toBeInTheDocument();
  expect(
    await screen.findByPlaceholderText("已配置，留空保持不变"),
  ).toHaveValue("");
  const user = userEvent.setup();
  await user.clear(screen.getByLabelText(/输入上下文预算/));
  await user.type(screen.getByLabelText(/输入上下文预算/), "32000");
  await user.click(
    screen.getByRole("button", { name: "保存配置", exact: true }),
  );
  expect(await screen.findByText("配置已保存。")).toBeInTheDocument();
  expect(adapter.save).toHaveBeenCalledWith(
    "deepseek",
    expect.objectContaining({ apiKey: "", maxInputTokens: 32000, revision: 1 }),
  );
});

it("loads and saves explicit memory through the Agent service", async () => {
  const conversation = createConversation("memory-conversation");
  const taskAdapter = {
    info: {
      id: "test-agent",
      label: "Agent",
      isSample: false,
      readOnlyAnalysis: true,
    },
    restore: async () => ({
      conversations: [conversation],
      tasks: [],
      contents: [],
      skills: [],
    }),
    readMemory: vi.fn(async () => ({ text: "偏好日线", revision: "1" })),
    saveMemory: vi.fn(async (body) => ({ ...body, revision: "2" })),
  };
  render(
    <MemoryRouter initialEntries={["/assistant?view=skills"]}>
      <App taskAdapter={taskAdapter} />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("tab", { name: "记忆", exact: true }),
  );
  const editor = await screen.findByDisplayValue("偏好日线");
  await user.clear(editor);
  await user.type(editor, "偏好月线");
  await user.click(screen.getByRole("button", { name: "保存记忆" }));
  expect(await screen.findByText("记忆已保存")).toBeInTheDocument();
  expect(taskAdapter.saveMemory).toHaveBeenCalledWith({
    text: "偏好月线",
    revision: "1",
  });
});
