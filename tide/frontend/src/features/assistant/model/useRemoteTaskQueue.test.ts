import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { type TaskAdapter, type TaskSnapshot } from "./tasks";
import { useRemoteTaskQueue } from "./useRemoteTaskQueue";

const snapshot: TaskSnapshot = {
  question: "继续研究",
  context: null,
  model: {
    providerId: "model",
    providerName: "Model",
    modelId: "test",
    revision: 1,
  },
  skills: [],
  documents: [],
  tools: [],
  previousTaskId: null,
  source: {
    id: "tide-agent",
    label: "Agent",
    isSample: false,
    readOnlyAnalysis: true,
  },
};
function setup() {
  const item = { id: "q1", label: snapshot.question, snapshot };
  const state = {
    conversations: [],
    taskIds: [],
    queues: {
      c1: {
        items: [item],
        paused: true,
        reason: "",
        revision: 3,
        afterTaskId: null,
        interruptTaskId: null,
      },
    },
  };
  const source = {
    read: vi.fn(async () => structuredClone(state)),
    enqueue: vi.fn<NonNullable<TaskAdapter["queue"]>["enqueue"]>(
      async () => {},
    ),
    control: vi.fn<NonNullable<TaskAdapter["queue"]>["control"]>(
      async () => {},
    ),
  };
  const controller = {
    source,
    available: true,
    receive: vi.fn(async () => {}),
    blockReason: () => "",
    clearDraft: vi.fn(),
  };
  return { source, controller, state };
}

describe("durable task queue", () => {
  it("restores pending messages and waits for server acceptance before clearing the draft", async () => {
    const { controller, source } = setup();
    let accept = () => {};
    source.enqueue.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          accept = resolve;
        }),
    );
    const hook = renderHook(() => useRemoteTaskQueue(controller));
    await waitFor(() =>
      expect(hook.result.current.conversations.c1.items).toHaveLength(1),
    );
    let sending: Promise<boolean>;
    act(() => {
      sending = hook.result.current.enqueue("c1", snapshot);
    });
    expect(controller.clearDraft).not.toHaveBeenCalled();
    expect(hook.result.current.busy).toBe(true);
    await act(async () => {
      accept();
      await sending;
    });
    expect(controller.clearDraft).toHaveBeenCalledWith("c1", snapshot.question);
    expect(source.enqueue.mock.calls[0][2]).toEqual(snapshot);
    hook.unmount();
    const reopened = renderHook(() => useRemoteTaskQueue(controller));
    await waitFor(() =>
      expect(reopened.result.current.conversations.c1.items[0].id).toBe("q1"),
    );
    reopened.unmount();
  });

  it("keeps pending items on rejected mutations and uses the saved revision", async () => {
    const { controller, source } = setup();
    source.control.mockRejectedValue(new Error("队列已变化"));
    source.enqueue.mockRejectedValue(new Error("无法保存"));
    const hook = renderHook(() => useRemoteTaskQueue(controller));
    await waitFor(() =>
      expect(hook.result.current.conversations.c1.items).toHaveLength(1),
    );
    await act(async () => {
      await hook.result.current.remove("c1", "q1");
    });
    expect(source.control).toHaveBeenCalledWith("c1", 3, "remove", "q1");
    expect(hook.result.current.error).toBe("队列已变化");
    expect(hook.result.current.conversations.c1.items).toHaveLength(1);
    await act(async () => {
      expect(await hook.result.current.enqueue("c1", snapshot)).toBe(false);
    });
    expect(controller.clearDraft).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("requests an interrupt without starting another local task", async () => {
    const { controller, source } = setup();
    const hook = renderHook(() => useRemoteTaskQueue(controller));
    await waitFor(() =>
      expect(hook.result.current.conversations.c1).toBeDefined(),
    );
    const adjusted = { ...snapshot, question: "原问题加调整要求" };
    await act(async () => {
      await hook.result.current.enqueue("c1", adjusted, true, "新要求");
    });
    expect(source.enqueue).toHaveBeenCalledWith(
      expect.any(String),
      "c1",
      adjusted,
      true,
    );
    expect(controller.clearDraft).toHaveBeenCalledWith("c1", "新要求");
    hook.unmount();
  });
});
