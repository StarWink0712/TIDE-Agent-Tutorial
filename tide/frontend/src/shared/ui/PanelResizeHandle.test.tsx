import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import PanelResizeHandle, { usePanelWidth } from "./PanelResizeHandle";

function Panel({ save }: { save: (width: number) => Promise<boolean> }) {
  const [value, setValue] = useState(236);
  const width = usePanelWidth(value, async (next) => {
    const saved = await save(next);
    if (saved) setValue(next);
    return saved;
  });
  return (
    <PanelResizeHandle
      label="面板宽度"
      value={width.width}
      min={200}
      max={360}
      {...width}
    />
  );
}

it("commits keyboard changes within bounds and restores the confirmed width on failure", async () => {
  const save = vi.fn().mockResolvedValue(true);
  render(<Panel save={save} />);
  const separator = screen.getByRole("separator");
  await act(async () => fireEvent.keyDown(separator, { key: "End" }));
  expect(separator).toHaveAttribute("aria-valuenow", "360");
  await act(async () => fireEvent.keyDown(separator, { key: "ArrowRight" }));
  expect(save).toHaveBeenLastCalledWith(360);
  save.mockResolvedValue(false);
  await act(async () => fireEvent.keyDown(separator, { key: "Home" }));
  expect(separator).toHaveAttribute("aria-valuenow", "360");
});

it("previews dragging without saving each move and cancels on lost capture", async () => {
  const save = vi.fn().mockResolvedValue(true);
  render(<Panel save={save} />);
  const separator = screen.getByRole("separator");
  separator.setPointerCapture = vi.fn();
  separator.releasePointerCapture = vi.fn();
  const pointer = (name: string, clientX: number) =>
    fireEvent(
      separator,
      new MouseEvent(name, { bubbles: true, button: 0, clientX }),
    );
  pointer("pointerdown", 100);
  pointer("pointermove", 140);
  expect(separator).toHaveAttribute("aria-valuenow", "276");
  expect(save).not.toHaveBeenCalled();
  pointer("lostpointercapture", 140);
  expect(separator).toHaveAttribute("aria-valuenow", "236");
  pointer("pointerdown", 100);
  await act(async () => pointer("pointerup", 120));
  expect(save).toHaveBeenCalledExactlyOnceWith(256);
  expect(separator).toHaveAttribute("aria-valuenow", "256");
});
