import Icon from "../../../shared/ui/Icon.jsx";
import { useAgentTasks } from "../model/AgentTasksContext";

export default function TaskQueue({
  conversationId,
}: {
  conversationId: string;
}) {
  const { queue } = useAgentTasks();
  const current = queue.conversations[conversationId];
  if (!current?.items.length)
    return queue.error ? <p role="alert">{queue.error}</p> : null;
  return (
    <section className="agent-message-queue" aria-label="待发送队列">
      <header>
        <span>
          待发送 <strong>{current.items.length}</strong>
        </span>
        <button
          className="text-button"
          disabled={queue.busy}
          onClick={() =>
            current.paused
              ? queue.resume(conversationId)
              : queue.pause(conversationId)
          }
        >
          {current.paused ? "继续队列" : "暂停队列"}
        </button>
      </header>
      {current.reason && <p role="status">{current.reason}</p>}
      {queue.error && <p role="alert">{queue.error}</p>}
      <ol>
        {current.items.map((item, index) => (
          <li key={item.id}>
            <span className="agent-queue-index">{index + 1}</span>
            <p title={item.label}>{item.label}</p>
            <div>
              <button
                className="icon-button"
                aria-label={`上移待发送消息 ${index + 1}`}
                disabled={
                  queue.busy || index === 0 || !!current.interruptTaskId
                }
                onClick={() => queue.move(conversationId, item.id, -1)}
              >
                <Icon name="down" className="agent-queue-up" size={13} />
              </button>
              <button
                className="icon-button"
                aria-label={`下移待发送消息 ${index + 1}`}
                disabled={
                  index === current.items.length - 1 ||
                  queue.busy ||
                  !!current.interruptTaskId
                }
                onClick={() => queue.move(conversationId, item.id, 1)}
              >
                <Icon name="down" size={13} />
              </button>
              <button
                className="icon-button"
                aria-label={`移除待发送消息 ${index + 1}`}
                disabled={queue.busy}
                onClick={() => queue.remove(conversationId, item.id)}
              >
                <Icon name="close" size={13} />
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
