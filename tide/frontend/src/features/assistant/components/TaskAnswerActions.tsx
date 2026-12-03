import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Icon from "../../../shared/ui/Icon.jsx";
import { researchTime } from "../model/research";

interface AnswerAction {
  id: string;
  label: string;
  icon: string;
  disabled?: boolean;
  run(): void;
}

export default function TaskAnswerActions({
  text,
  actions,
  completedAt,
}: {
  text: string;
  actions: AnswerAction[];
  completedAt: string | null;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!position) return;
    panel.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus();
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Node &&
        (panel.current?.contains(event.target) ||
          trigger.current?.contains(event.target))
      )
        return;
      setPosition(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPosition(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [position]);
  return (
    <div className="agent-answer-actions">
      <button
        className="icon-button"
        aria-label="复制回答"
        title={copied ? "已复制" : "复制回答"}
        disabled={!text}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setError("");
          } catch {
            setCopied(false);
            setError("复制失败，请重试。");
          }
        }}
      >
        <Icon name={copied ? "check" : "copy"} size={15} />
      </button>
      <button
        ref={trigger}
        className="icon-button"
        aria-label="更多回答操作"
        title="更多"
        aria-expanded={!!position}
        onClick={(event) => {
          if (position) {
            setPosition(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          const below = rect.bottom < window.innerHeight / 2;
          setPosition({
            left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)),
            ...(below
              ? {
                  top: rect.bottom + 6,
                  maxHeight: window.innerHeight - rect.bottom - 14,
                }
              : {
                  bottom: window.innerHeight - rect.top + 6,
                  maxHeight: rect.top - 14,
                }),
          });
        }}
      >
        <Icon name="more" size={17} />
      </button>
      {error && <span role="alert">{error}</span>}
      {position &&
        createPortal(
          <div
            ref={panel}
            className="agent-answer-menu"
            style={position}
            role="group"
            aria-label="回答操作"
          >
            {completedAt && (
              <div className="agent-answer-completed">
                <span>回答完成</span>
                <time
                  aria-label="回答完成时间"
                  dateTime={completedAt}
                  title="北京时间"
                >
                  {researchTime(Date.parse(completedAt))}
                </time>
              </div>
            )}
            {actions.map((action) => (
              <button
                key={action.id}
                disabled={action.disabled}
                onClick={() => {
                  setPosition(null);
                  trigger.current?.focus();
                  action.run();
                }}
              >
                <Icon name={action.icon} size={15} />
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
