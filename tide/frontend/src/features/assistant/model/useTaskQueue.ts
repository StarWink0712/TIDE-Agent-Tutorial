import { useEffect, useEffectEvent, useRef, useState } from "react";
import { taskActive, type AgentTask, type TaskSnapshot } from "./tasks";

export interface QueuedMessage {
  id: string;
  label: string;
  snapshot: TaskSnapshot;
}
export interface ConversationQueue {
  items: QueuedMessage[];
  afterTaskId: string | null;
  interruptTaskId: string | null;
  paused: boolean;
  reason: string;
  revision?: number;
}
interface QueueController {
  tasks: AgentTask[];
  conversationIds: string[];
  available: boolean;
  blockReason(
    id: string,
    snapshot: TaskSnapshot,
    allowPending?: boolean,
  ): string;
  start(id: string, snapshot: TaskSnapshot): string | null;
  stop(id: string): Promise<void>;
  clearDraft(id: string): void;
}

export function useTaskQueue(controller: QueueController) {
  const [conversations, setConversations] = useState<
    Record<string, ConversationQueue>
  >({});
  const submitting = useRef(new Set<string>());
  const hasMessages = Object.values(conversations).some(
    (queue) => queue.items.length,
  );
  useEffect(() => {
    submitting.current.clear();
  }, [conversations]);
  useEffect(() => {
    if (!hasMessages) return;
    const confirmLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", confirmLeave);
    return () => window.removeEventListener("beforeunload", confirmLeave);
  }, [hasMessages]);

  const pause = (id: string, reason = "") =>
    setConversations((current) =>
      current[id]
        ? {
            ...current,
            [id]: {
              ...current[id],
              paused: true,
              reason,
              interruptTaskId: null,
            },
          }
        : current,
    );

  const dispatch = useEffectEvent(() => {
    for (const [id, queue] of Object.entries(conversations)) {
      if (!controller.conversationIds.includes(id)) {
        setConversations((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        continue;
      }
      if (!controller.available || queue.paused || !queue.items.length)
        continue;
      const tasks = controller.tasks.filter(
        (task) => task.conversationId === id,
      );
      if (tasks.some(taskActive)) continue;
      const previous = tasks.find((task) => task.id === queue.afterTaskId);
      if (
        previous &&
        previous.status !== "completed" &&
        !(
          previous.status === "stopped" && queue.interruptTaskId === previous.id
        )
      ) {
        pause(
          id,
          previous.status === "failed"
            ? "上一条任务失败，队列已暂停。"
            : "任务已停止，队列已暂停。",
        );
        continue;
      }
      const snapshot = {
        ...queue.items[0].snapshot,
        previousTaskId: tasks.at(-1)?.id ?? null,
      };
      const reason = controller.blockReason(id, snapshot);
      if (reason) {
        pause(id, reason);
        continue;
      }
      const taskId = controller.start(id, snapshot);
      if (taskId)
        setConversations((current) => ({
          ...current,
          [id]: {
            ...current[id],
            items: current[id].items.slice(1),
            afterTaskId: taskId,
            interruptTaskId: null,
          },
        }));
    }
  });
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) dispatch();
    });
    return () => {
      cancelled = true;
    };
  }, [
    conversations,
    controller.tasks,
    controller.conversationIds,
    controller.available,
  ]);

  const enqueue = (
    id: string,
    snapshot: TaskSnapshot,
    interrupt = false,
    label = snapshot.question,
  ) => {
    if (
      submitting.current.has(id) ||
      controller.blockReason(id, snapshot, true)
    )
      return false;
    const active = controller.tasks.find(
      (task) => task.conversationId === id && taskActive(task),
    );
    if (interrupt && (!active || active.status === "stopping")) return false;
    const interruptTaskId = interrupt && active ? active.id : null;
    submitting.current.add(id);
    const item = {
      id: crypto.randomUUID(),
      label,
      snapshot: structuredClone(snapshot),
    };
    setConversations((current) => {
      const queue = current[id]?.items.length
        ? current[id]
        : {
            items: [],
            afterTaskId: active?.id ?? null,
            interruptTaskId: null,
            paused: false,
            reason: "",
          };
      return {
        ...current,
        [id]: interruptTaskId
          ? {
              ...queue,
              items: [item, ...queue.items],
              afterTaskId: interruptTaskId,
              interruptTaskId,
              paused: false,
              reason: "",
            }
          : { ...queue, items: [...queue.items, item] },
      };
    });
    controller.clearDraft(id);
    if (interrupt && active) void controller.stop(active.id);
    return true;
  };
  return {
    conversations,
    enqueue,
    pause,
    resume(id: string) {
      setConversations((current) =>
        current[id]
          ? {
              ...current,
              [id]: {
                ...current[id],
                paused: false,
                reason: "",
                afterTaskId: null,
                interruptTaskId: null,
              },
            }
          : current,
      );
    },
    remove(id: string, itemId: string) {
      setConversations((current) => ({
        ...current,
        [id]: {
          ...current[id],
          items: current[id].items.filter((item) => item.id !== itemId),
          ...(current[id].interruptTaskId && current[id].items[0]?.id === itemId
            ? { paused: true, reason: "", interruptTaskId: null }
            : {}),
        },
      }));
    },
    move(id: string, itemId: string, direction: -1 | 1) {
      setConversations((current) => {
        const queue = current[id];
        if (queue.interruptTaskId) return current;
        const index = queue.items.findIndex((item) => item.id === itemId);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= queue.items.length)
          return current;
        const items = [...queue.items];
        [items[index], items[nextIndex]] = [items[nextIndex], items[index]];
        return { ...current, [id]: { ...queue, items } };
      });
    },
  };
}
