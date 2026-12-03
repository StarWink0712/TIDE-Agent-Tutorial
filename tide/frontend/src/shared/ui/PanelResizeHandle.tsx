import { useRef, useState, type RefObject } from "react";
import "../styles/resize.css";

export function usePanelWidth(
  value: number,
  save: (value: number) => Promise<boolean>,
) {
  const [draft, setDraft] = useState<number | null>(null);
  return {
    width: draft ?? value,
    preview: setDraft,
    cancel: () => setDraft(null),
    commit: async (next: number) => {
      setDraft(next);
      await save(next);
      setDraft(null);
    },
  };
}

export default function PanelResizeHandle({
  label,
  value,
  min,
  max,
  reverse = false,
  percentOf,
  disabled,
  preview,
  commit,
  cancel,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  reverse?: boolean;
  percentOf?: RefObject<HTMLElement | null>;
  disabled?: boolean;
  preview: (value: number) => void;
  commit: (value: number) => Promise<void>;
  cancel: () => void;
}) {
  const drag = useRef<{ x: number; value: number; scale: number } | null>(null);
  const clamp = (width: number) =>
    Math.round(Math.max(min, Math.min(max, width)));
  const fromPointer = (x: number) => {
    const start = drag.current!;
    return clamp(
      start.value + (x - start.x) * start.scale * (reverse ? -1 : 1),
    );
  };
  return (
    <div
      className="panel-resize-handle"
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      aria-valuetext={`${Math.round(value)}${percentOf ? "%" : "像素"}`}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(event) => {
        if (
          disabled ||
          !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
        )
          return;
        event.preventDefault();
        let next = value;
        if (event.key === "Home") next = min;
        else if (event.key === "End") next = max;
        else
          next +=
            (event.key === "ArrowRight" ? 1 : -1) *
            (reverse ? -1 : 1) *
            (percentOf ? 2 : 16);
        void commit(clamp(next));
      }}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        drag.current = {
          x: event.clientX,
          value,
          scale: percentOf ? 100 / percentOf.current!.clientWidth : 1,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current) preview(fromPointer(event.clientX));
      }}
      onPointerUp={(event) => {
        if (!drag.current) return;
        const next = fromPointer(event.clientX);
        drag.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
        void commit(next);
      }}
      onLostPointerCapture={() => {
        if (drag.current) {
          drag.current = null;
          cancel();
        }
      }}
    />
  );
}
