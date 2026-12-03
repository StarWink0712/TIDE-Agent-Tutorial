// 学习入口：第 06 章。队列以服务端保存的版本为准，前端负责展示和提交控制意图。
// generation 防止较早的读取晚到后覆盖新状态；revision 防止过期的排序/删除操作。
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { TaskAdapter, TaskSnapshot } from "./tasks";
import type { ConversationQueue } from "./useTaskQueue";

interface Controller {
  source: TaskAdapter["queue"];
  available: boolean;
  receive(
    state: Awaited<ReturnType<NonNullable<TaskAdapter["queue"]>["read"]>>,
    signal: AbortSignal,
  ): Promise<void>;
  blockReason(
    id: string,
    snapshot: TaskSnapshot,
    allowPending: boolean,
  ): string;
  clearDraft(id: string, text: string): void;
}

export function useRemoteTaskQueue(controller: Controller) {
  const [conversations, setConversations] = useState<
    Record<string, ConversationQueue>
  >({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const generation = useRef(0);
  const lifetime = useRef(new AbortController());

  const refresh = async (signal: AbortSignal) => {
    if (!controller.source || signal.aborted) return;
    const version = ++generation.current;
    const state = await controller.source.read(signal);
    if (signal.aborted || version !== generation.current) return;
    await controller.receive(state, signal);
    if (!signal.aborted && version === generation.current)
      setConversations(state.queues);
  };
  const poll = useEffectEvent(async (signal: AbortSignal) => {
    if (writing.current) return;
    try {
      await refresh(signal);
    } catch (cause) {
      if (!signal.aborted)
        setError(cause instanceof Error ? cause.message : "无法读取队列");
    }
  });
  useEffect(() => {
    const abort = new AbortController();
    lifetime.current = abort;
    if (!controller.source || !controller.available) return () => abort.abort();
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await poll(abort.signal);
      if (!abort.signal.aborted) timer = setTimeout(tick, 2000);
    };
    void tick();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [controller.source, controller.available]);

  const mutate = async (
    // 操作完成后重新读取服务端状态，不只在页面数组里挪动条目。
    operation: () => Promise<void>,
    accepted?: () => void,
  ) => {
    if (writing.current) return false;
    writing.current = true;
    generation.current += 1;
    setBusy(true);
    setError("");
    let saved = false;
    try {
      await operation();
      saved = true;
      accepted?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "队列操作失败");
    }
    try {
      await refresh(lifetime.current.signal);
    } catch (cause) {
      if (!lifetime.current.signal.aborted)
        setError(cause instanceof Error ? cause.message : "无法读取队列");
    } finally {
      writing.current = false;
      setBusy(false);
    }
    return saved;
  };
  const control = async (
    id: string,
    action: "pause" | "resume" | "remove" | "up" | "down",
    itemId?: string,
  ) => {
    const source = controller.source,
      queue = conversations[id];
    if (!source || queue?.revision === undefined) return;
    const revision = queue.revision;
    await mutate(() => source.control(id, revision, action, itemId));
  };
  return {
    conversations,
    error,
    busy,
    async enqueue(
      id: string,
      snapshot: TaskSnapshot,
      interrupt = false,
      label = snapshot.question,
    ) {
      const source = controller.source;
      if (!source || controller.blockReason(id, snapshot, true)) return false;
      return mutate(
        () =>
          source.enqueue(
            crypto.randomUUID(),
            id,
            structuredClone(snapshot),
            interrupt,
          ),
        () => controller.clearDraft(id, label),
      );
    },
    pause: (id: string) => control(id, "pause"),
    resume: (id: string) => control(id, "resume"),
    remove: (id: string, itemId: string) => control(id, "remove", itemId),
    move: (id: string, itemId: string, direction: -1 | 1) =>
      control(id, direction === -1 ? "up" : "down", itemId),
  };
}
