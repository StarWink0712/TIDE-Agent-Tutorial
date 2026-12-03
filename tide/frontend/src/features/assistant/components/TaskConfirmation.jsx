import Modal from "../../../shared/ui/Modal.jsx";
import { useAgentTasks } from "../model/AgentTasksContext";
import { researchTime } from "../model/research";

export function TaskSnapshotView({ snapshot }) {
  const context = snapshot.context;
  return (
    <div className="agent-task-snapshot" aria-label="任务快照">
      <dl>
        {snapshot.content && (
          <div>
            <dt>关联内容</dt>
            <dd>
              {snapshot.content.title} · v{snapshot.content.revision}
            </dd>
          </div>
        )}
        <div>
          <dt>行情范围</dt>
          <dd>
            {context
              ? `${context.contract.name} ${context.contract.code} · ${context.period}`
              : snapshot.contextText
                ? "已保存行情快照"
                : "未附带行情"}
          </dd>
        </div>
        {context && (
          <>
            <div>
              <dt>时间范围</dt>
              <dd>
                {context.candles.length
                  ? `${researchTime(context.candles[0].time)} 至 ${researchTime(context.candles.at(-1).time)}`
                  : "无样本"}
                （北京时间）
              </dd>
            </div>
            <div>
              <dt>行情样本</dt>
              <dd>
                {context.candles.length} 根 {context.selection && "· 图表区间"}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>模型</dt>
          <dd>
            {snapshot.model.providerName} · {snapshot.model.modelId} · 配置修订{" "}
            {snapshot.model.revision}
          </dd>
        </div>
        <div>
          <dt>Skill</dt>
          <dd>
            {snapshot.skills.length
              ? snapshot.skills.map((skill) => (
                  <span key={skill.id}>
                    {skill.name} · {skill.version}
                    {skill.version !== `修订 ${skill.revision}` &&
                      ` · 修订 ${skill.revision}`}
                    {skill.commit && ` · ${skill.commit}`}
                  </span>
                ))
              : "未选择"}
          </dd>
        </div>
        <div>
          <dt>指令文档</dt>
          <dd>
            {snapshot.documents.length
              ? snapshot.documents.map((document) => (
                  <details key={document.id}>
                    <summary>
                      {document.name} · v{document.revision}
                    </summary>
                    <pre>{document.content}</pre>
                  </details>
                ))
              : "未选择"}
          </dd>
        </div>
        <div>
          <dt>可用工具</dt>
          <dd>
            {snapshot.tools.length
              ? snapshot.tools.map((tool) => (
                  <span key={`${tool.serviceId}:${tool.toolId}`}>
                    {tool.serviceName} / {tool.name} · {tool.version}
                  </span>
                ))
              : "未选择"}
          </dd>
        </div>
      </dl>
      {snapshot.contextText && !context && (
        <details>
          <summary>行情快照</summary>
          <pre>{snapshot.contextText}</pre>
        </details>
      )}
    </div>
  );
}
export default function TaskConfirmation({
  conversationId,
  snapshot,
  retryOf = null,
  close,
}) {
  const tasks = useAgentTasks();
  const reason = tasks.startBlockReason(conversationId, snapshot);
  return (
    <Modal
      title={retryOf ? "确认重试分析" : "确认发起任务"}
      eyebrow="AGENT / CONTEXT"
      close={close}
      className="agent-task-confirmation"
    >
      {snapshot.source.isSample && (
        <span className="assistant-draft-badge">任务样例</span>
      )}
      <section className="agent-task-question">
        <h3>本次问题</h3>
        <p>{snapshot.question}</p>
      </section>
      <TaskSnapshotView snapshot={snapshot} />
      {retryOf && (
        <p className="modal-description">
          使用上述配置创建新任务，原失败记录保留。
        </p>
      )}
      {reason && (
        <p role="alert" className="assistant-record-error">
          {reason}
        </p>
      )}
      <div className="modal-footer">
        <button className="button secondary" onClick={close}>
          返回修改
        </button>
        <button
          className="button primary"
          disabled={!!reason}
          onClick={() => {
            if (tasks.start(conversationId, snapshot, retryOf)) close();
          }}
        >
          确认并发送
        </button>
      </div>
    </Modal>
  );
}
