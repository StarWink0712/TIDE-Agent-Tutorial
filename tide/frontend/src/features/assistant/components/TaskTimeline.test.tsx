import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { taskFixtureSnapshot } from "../../../mocks/agentTasks";
import { createTask } from "../model/tasks";
import TaskTimeline from "./TaskTimeline";

afterEach(() => vi.unstubAllGlobals());

it("follows output at the bottom but preserves the reading position when scrolling or adding queued rounds", () => {
  let resize = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const first = createTask("c", taskFixtureSnapshot(), null, "first");
  const second = createTask("c", taskFixtureSnapshot(), null, "second");
  const tasks = [first, second];
  const select = vi.fn();
  const view = (selected = second.id) => (
    <TaskTimeline tasks={tasks} selectedTaskId={selected} onSelect={select}>
      {(task) => task.id}
    </TaskTimeline>
  );
  const { rerender } = render(view());
  const viewport = screen.getByRole("region", { name: "对话消息" });
  let height = 1400;
  let top = 0;
  Object.defineProperties(viewport, {
    clientHeight: { value: 400 },
    scrollHeight: { get: () => height },
    scrollTop: {
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, height - 400));
      },
    },
  });
  for (const [index, round] of screen.getAllByRole("article").entries()) {
    vi.spyOn(round, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, index * 700 - top, 500, 700),
    );
  }
  act(() => resize());
  expect(top).toBe(1000);
  expect(screen.queryByRole("button", { name: "回到最新" })).toBeNull();
  viewport.scrollTop = 120;
  fireEvent.scroll(viewport);
  height = 1700;
  act(() => resize());
  expect(top).toBe(120);
  expect(
    screen.getByRole("button", { name: "第 1 次 · 等待执行" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(select).not.toHaveBeenCalled();

  const third = createTask("c", taskFixtureSnapshot(), null, "third");
  tasks.push(third);
  rerender(view(third.id));
  act(() => resize());
  expect(top).toBe(120);
  expect(screen.getAllByRole("article")).toHaveLength(3);

  fireEvent.click(screen.getByRole("button", { name: "回到最新" }));
  expect(top).toBe(1300);
  height = 1900;
  act(() => resize());
  expect(top).toBe(1500);
  fireEvent.click(screen.getByRole("button", { name: "第 1 次 · 等待执行" }));
  expect(top).toBe(0);
  expect(select).toHaveBeenLastCalledWith(first.id);
  expect(screen.getAllByRole("article")).toHaveLength(3);
  rerender(view(second.id));
  expect(top).toBe(700);
});
