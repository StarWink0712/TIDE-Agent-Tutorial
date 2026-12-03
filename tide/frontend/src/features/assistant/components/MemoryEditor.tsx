import { useEffect, useState } from "react";
import { useAgentTasks } from "../model/AgentTasksContext";

export default function MemoryEditor() {
  const { readMemory, saveMemory } = useAgentTasks();
  const [memory, setMemory] = useState<{
    text: string;
    revision: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void readMemory?.(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setMemory(value);
          setError("");
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setError(error instanceof Error ? error.message : "无法读取记忆。");
      });
    return () => controller.abort();
  }, [readMemory, reload]);
  return (
    <section className="assistant-memory-editor" aria-label="长期记忆">
      <header className="assistant-library-header">
        <h3>长期记忆</h3>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setSaved(false);
            setReload(reload + 1);
          }}
        >
          重新读取
        </button>
      </header>
      <div className="skill-field">
        <label htmlFor="agent-memory">AGENTS.md</label>
        <textarea
          id="agent-memory"
          aria-label="长期记忆正文"
          value={memory?.text ?? ""}
          disabled={!memory || busy}
          maxLength={200000}
          rows={15}
          onChange={(event) => {
            if (memory) setMemory({ ...memory, text: event.target.value });
            setSaved(false);
          }}
        />
      </div>
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">记忆已保存</p>}
      <div className="modal-footer">
        <button
          className="button secondary"
          disabled={!memory || busy}
          onClick={() => {
            if (memory) setMemory({ ...memory, text: "" });
            setSaved(false);
          }}
        >
          清空正文
        </button>
        <button
          className="button primary"
          disabled={!memory || busy}
          onClick={async () => {
            if (!memory || !saveMemory) return;
            setBusy(true);
            setError("");
            setSaved(false);
            try {
              setMemory(await saveMemory(memory));
              setSaved(true);
            } catch (error) {
              setError(
                error instanceof Error ? error.message : "无法保存记忆。",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          保存记忆
        </button>
      </div>
    </section>
  );
}
