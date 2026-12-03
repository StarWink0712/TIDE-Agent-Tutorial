import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { taskLabels } from "../model/tasks";
import type { AgentTask } from "../model/tasks";

interface Props {
  tasks: AgentTask[];
  selectedTaskId: string;
  onSelect: (id: string) => void;
  children: (task: AgentTask) => ReactNode;
  footer?: ReactNode;
}

function scrollToRound(viewport: HTMLElement, id: string) {
  const round = Array.from(
    viewport.querySelectorAll<HTMLElement>("[data-task-id]"),
  ).find((element) => element.dataset.taskId === id);
  if (round) {
    viewport.scrollTop +=
      round.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
  }
}

export default function TaskTimeline({
  tasks,
  selectedTaskId,
  onSelect,
  children,
  footer,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const previous = useRef<{ selected: string; latest: string } | null>(null);
  const latest = tasks.at(-1)!.id;
  const [visibleId, setVisibleId] = useState(selectedTaskId);
  const [away, setAway] = useState(false);

  const trackScroll = () => {
    const element = viewport.current;
    if (!element) return;
    const atBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight < 48;
    following.current = atBottom;
    setAway(!atBottom);
    const top = element.getBoundingClientRect().top;
    const rounds = Array.from(
      element.querySelectorAll<HTMLElement>("[data-task-id]"),
    );
    const current = rounds
      .reverse()
      .find((round) => round.getBoundingClientRect().top <= top + 64);
    setVisibleId(atBottom ? latest : current?.dataset.taskId || tasks[0].id);
  };
  const measure = useEffectEvent(trackScroll);

  useLayoutEffect(() => {
    const element = viewport.current!;
    const before = previous.current;
    if (
      !before ||
      (before.selected !== selectedTaskId && before.latest === latest)
    ) {
      following.current = selectedTaskId === latest;
      if (!following.current) scrollToRound(element, selectedTaskId);
    }
    if (following.current) element.scrollTop = element.scrollHeight;
    previous.current = { selected: selectedTaskId, latest };

    // Markdown and charts can change height after the task event is rendered.
    const observer = new ResizeObserver(() => {
      if (following.current) element.scrollTop = element.scrollHeight;
      measure();
    });
    observer.observe(content.current!);
    observer.observe(element);
    return () => observer.disconnect();
  }, [selectedTaskId, latest]);

  const jump = (id: string, toBottom = false) => {
    const element = viewport.current!;
    if (toBottom) element.scrollTop = element.scrollHeight;
    else scrollToRound(element, id);
    trackScroll();
    previous.current = { selected: id, latest };
    onSelect(id);
  };

  return (
    <section className="agent-task-feed" aria-label="Agent 任务">
      <div
        ref={viewport}
        className="agent-task-scroll"
        role="region"
        aria-label="对话消息"
        tabIndex={0}
        onScroll={trackScroll}
      >
        <div ref={content}>
          {tasks.map((task, index) => (
            <article
              key={task.id}
              data-task-id={task.id}
              aria-label={`第 ${index + 1} 轮对话`}
            >
              {children(task)}
            </article>
          ))}
          {footer}
        </div>
      </div>
      {tasks.length > 1 && (
        <div className="agent-task-rounds" role="group" aria-label="任务历史">
          {tasks.map((task, index) => (
            <button
              key={task.id}
              aria-label={`第 ${index + 1} 次 · ${taskLabels[task.status]}`}
              title={`${index + 1} · ${taskLabels[task.status]}\n${task.snapshot.question}`}
              aria-pressed={task.id === visibleId}
              onClick={() => jump(task.id)}
            >
              <span />
            </button>
          ))}
        </div>
      )}
      {away && (
        <button
          className="agent-task-latest"
          onClick={() => jump(latest, true)}
        >
          回到最新
        </button>
      )}
    </section>
  );
}
