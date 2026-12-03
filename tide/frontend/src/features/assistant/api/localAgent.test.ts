import { expect, it, vi } from "vitest";
import { localAgent, parseAgentEvent, parseAgentTask } from "./localAgent";

const event = (type: string, sequence: number, data = {}) => ({
  task_id: "task-1",
  event_id: `event-${sequence}`,
  sequence,
  at: "2026-12-02T04:00:00Z",
  type,
  data,
});
it("recognizes new business research and script execution tools", () => {
  for (const name of [
    "query_indicators",
    "compare_contracts",
    "calculate_spread",
    "get_term_structure",
    "get_settlements",
    "get_member_ranking",
    "get_trading_calendar",
    "download_research_data",
    "run_research_script",
  ]) {
    expect(
      parseAgentEvent(
        event("approval", 2, { name, call_id: "research", input: {} }),
      ).type,
    ).toBe("approval");
  }
});
it("automatically approves only registered built-in tool versions", () => {
  const tools = localAgent.builtInTools!;
  expect(tools.every((tool) => localAgent.canAutoApprove?.(tool))).toBe(true);
  const tool = tools[0];
  expect(
    localAgent.canAutoApprove?.({ ...tool, serviceId: "external-mcp" }),
  ).toBe(false);
  expect(localAgent.canAutoApprove?.({ ...tool, serviceRevision: 2 })).toBe(
    false,
  );
  expect(localAgent.canAutoApprove?.({ ...tool, toolId: "execute" })).toBe(
    false,
  );
});
it("restores task text and pending memory approval from ordered server events", () => {
  const task = parseAgentTask({
    request: {
      id: "task-1",
      conversation_id: "conversation-1",
      question: "记住偏好",
      context_text: "",
    },
    provider: {
      id: "deepseek",
      name: "DeepSeek",
      revision: 1,
      config: { model_id: "deepseek-chat" },
    },
    created_at: "2026-12-02T04:00:00Z",
    events: [
      event("started", 1),
      event("text", 2, { text: "准备保存" }),
      event("approval", 3, {
        name: "write_file",
        call_id: "call-1",
        input: { file_path: "/memories/AGENTS.md" },
      }),
    ],
    pending: [],
  });
  expect(task.body).toBe("准备保存");
  expect(task.status).toBe("awaiting_approval");
  expect(task.calls[0].tool.serviceId).toBe("tide-memory");
  expect(() =>
    parseAgentEvent(event("approval", 4, { name: "execute" })),
  ).toThrow();
});
it("handles split SSE frames and ends on a terminal event", async () => {
  const frames = [event("text", 2, { text: "你好" }), event("completed", 3)]
    .map((value) => `data: ${JSON.stringify(value)}\n\n`)
    .join("");
  const bytes = new TextEncoder().encode(frames);
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, 31));
          controller.enqueue(bytes.slice(31));
          controller.close();
        },
      }),
    ),
  );
  const receive = vi.fn();
  try {
    await localAgent.observe?.(
      "task-1",
      1,
      receive,
      new AbortController().signal,
    );
    expect(receive.mock.calls.map((call) => call[0].type)).toEqual([
      "text",
      "completed",
    ]);
    expect(fetcher.mock.calls[0][0]).toContain("after=1");
  } finally {
    fetcher.mockRestore();
  }
});

it("replays an approved content tool without failing authorization", () => {
  const content = {
    id: "board-1",
    conversation_id: "conversation-1",
    versions: [
      {
        revision: 1,
        updated_at: "2026-12-02T04:00:00Z",
        title: "螺纹看板",
        body: {
          kind: "watchboard",
          symbols: ["KQ.m@SHFE.rb"],
          columns: ["last"],
          period: "1分钟",
        },
      },
    ],
  };
  const task = parseAgentTask({
    request: {
      id: "task-1",
      conversation_id: "conversation-1",
      question: "做个看板",
      context_text: "",
    },
    provider: {
      id: "deepseek",
      name: "DeepSeek",
      revision: 1,
      config: { model_id: "deepseek-chat" },
    },
    created_at: "2026-12-02T04:00:00Z",
    pending: [],
    events: [
      event("started", 1),
      event("approval", 2, {
        name: "publish_content",
        call_id: "call-1",
        input: {},
      }),
      event("call-approved", 3, { call_id: "call-1" }),
      event("call-started", 4, { call_id: "call-1" }),
      event("content", 5, { content }),
      event("call-result", 6, {
        call_id: "call-1",
        output: "saved",
        error: null,
        duration_ms: 2,
      }),
      event("completed", 7),
    ],
  });
  expect(task.status).toBe("completed");
  expect(task.calls[0].status).toBe("succeeded");
  expect(task.contents[0].versions[0].title).toBe("螺纹看板");
  expect(() =>
    parseAgentEvent(
      event("content", 1, {
        content: {
          ...content,
          versions: [
            {
              revision: 1,
              updated_at: "now",
              title: "bad",
              body: { kind: "html" },
            },
          ],
        },
      }),
    ),
  ).toThrow();
});
