import { useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import { filterResearchRecords } from "../model/records";
import { researchTime } from "../model/research";
import { selectConversation } from "../model/workspace";
import ResearchReportView from "./ResearchReportView.jsx";
import RecordExportDialog from "./RecordExportDialog.jsx";

function RecordEditor({ record, save, close }) {
  const [title, setTitle] = useState(record.title);
  const [notes, setNotes] = useState(record.notes);
  const [error, setError] = useState("");
  return (
    <Modal
      title="编辑研究记录"
      close={close}
      className="assistant-record-editor"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) {
            setError("请输入研究标题。");
            return;
          }
          save({ title: title.trim(), notes });
        }}
      >
        <label className="assistant-record-field">
          研究标题
          <input
            value={title}
            maxLength={80}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="assistant-record-field">
          用户备注
          <textarea
            value={notes}
            maxLength={6000}
            rows={6}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="记录你的判断与后续问题"
          />
        </label>
        {error && (
          <p role="alert" className="assistant-record-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button className="button primary">保存记录</button>
        </div>
      </form>
    </Modal>
  );
}
export default function ResearchRecords({ locateEvidence, openConversation }) {
  const { workspace, setWorkspace } = useAgentWorkspace();
  const [filters, setFilters] = useState({
    query: "",
    symbol: "",
    startDate: "",
    endDate: "",
  });
  const [selectedId, setSelectedId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [exporting, setExporting] = useState(null);
  const invalidDates =
    filters.startDate && filters.endDate && filters.startDate > filters.endDate;
  const visible = filterResearchRecords(workspace.records, filters);
  const selected = visible.find((item) => item.id === selectedId) || visible[0];
  const contracts = [
    ...new Map(
      workspace.records.map((item) => [
        item.context.contract.id,
        item.context.contract,
      ]),
    ).values(),
  ];
  const field = (key, value) =>
    setFilters((current) => ({ ...current, [key]: value }));
  const source =
    selected &&
    workspace.conversations.find(
      (item) => item.id === selected.sourceConversationId,
    );
  const clear = () =>
    setFilters({ query: "", symbol: "", startDate: "", endDate: "" });
  return (
    <section className="assistant-records panel" aria-label="研究记录库">
      <header className="assistant-records-heading">
        <div>
          <span className="eyebrow">RESEARCH NOTES</span>
          <h2>研究记录</h2>
          <p>{workspace.records.length} 份收藏 · 本次会话</p>
        </div>
        <span>保留当时的分析，也留下自己的判断。</span>
      </header>
      <div className="assistant-record-filters">
        <label>
          关键词
          <input
            aria-label="搜索研究记录"
            placeholder="标题、合约、结论或备注"
            value={filters.query}
            onChange={(event) => field("query", event.target.value)}
          />
        </label>
        <label>
          合约
          <select
            value={filters.symbol}
            onChange={(event) => field("symbol", event.target.value)}
          >
            <option value="">全部合约</option>
            {contracts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} {item.code}
              </option>
            ))}
          </select>
        </label>
        <label>
          收藏日期从
          <input
            type="date"
            value={filters.startDate}
            onChange={(event) => field("startDate", event.target.value)}
          />
        </label>
        <label>
          至
          <input
            type="date"
            aria-label="收藏日期至"
            value={filters.endDate}
            onChange={(event) => field("endDate", event.target.value)}
          />
        </label>
        <button className="text-button" onClick={clear}>
          重置筛选
        </button>
      </div>
      {invalidDates && (
        <p className="assistant-record-error" role="alert">
          开始日期不能晚于结束日期。
        </p>
      )}
      {!visible.length ? (
        <div className="assistant-records-empty">
          <Icon name="book" size={36} />
          <h3>
            {workspace.records.length
              ? "没有匹配的研究记录"
              : "还没有收藏的研究"}
          </h3>
          <p>
            {workspace.records.length
              ? "调整合约、收藏日期或关键词。"
              : "在研究结果中点击“收藏研究”，保存当时的分析。"}
          </p>
          {workspace.records.length > 0 && (
            <button className="button secondary" onClick={clear}>
              清除筛选
            </button>
          )}
        </div>
      ) : (
        <div className="assistant-records-layout">
          <aside className="assistant-record-list" aria-label="已收藏研究">
            {visible.map((record) => (
              <button
                className={selected.id === record.id ? "active" : ""}
                key={record.id}
                aria-pressed={selected.id === record.id}
                onClick={() => setSelectedId(record.id)}
              >
                <strong>{record.title}</strong>
                <span>
                  {record.context.contract.code} · {record.context.period}
                </span>
                <p>{record.report.summary}</p>
                <time dateTime={record.createdAt}>
                  {researchTime(Date.parse(record.createdAt))}
                </time>
              </button>
            ))}
          </aside>
          <article
            className="assistant-record-detail"
            aria-label="研究记录详情"
          >
            <header>
              <div>
                <h2>{selected.title}</h2>
                <p>收藏于 {researchTime(Date.parse(selected.createdAt))}</p>
              </div>
              <div className="assistant-record-actions">
                <button
                  className="button secondary"
                  onClick={() => setEditing(selected)}
                >
                  编辑标题与备注
                </button>
                <button
                  className="button secondary"
                  onClick={() => setExporting(selected)}
                >
                  导出研究
                </button>
                <button
                  className="text-button"
                  onClick={() => setDeleting(selected)}
                >
                  删除记录
                </button>
              </div>
            </header>
            <div className="assistant-record-source">
              {source ? (
                <button
                  className="text-button"
                  onClick={() => {
                    setWorkspace((current) =>
                      selectConversation(current, source.id),
                    );
                    openConversation();
                  }}
                >
                  打开来源对话{source.archived ? "（已归档）" : ""}
                  <Icon name="arrow" size={13} />
                </button>
              ) : (
                <span>来源对话已删除</span>
              )}
              <span>
                生成于 {researchTime(Date.parse(selected.generatedAt))}
              </span>
            </div>
            <div className="research-context" aria-label="收藏时的分析范围">
              <div className="research-context-heading">
                <strong>{selected.context.contract.name}</strong>
                <span>{selected.context.contract.code}</span>
              </div>
              <div className="research-tags">
                <span>{selected.context.period}</span>
                <span>{selected.context.candles.length} 根样本</span>
              </div>
              <p>
                {researchTime(selected.context.candles[0].time)} 至{" "}
                {researchTime(selected.context.candles.at(-1).time)}（北京时间）
              </p>
            </div>
            <ResearchReportView
              selectedSkills={selected.selectedSkills}
              context={selected.context}
              report={selected.report}
              locateEvidence={locateEvidence}
            />
            <section
              className="assistant-record-notes"
              aria-label="独立用户备注"
            >
              <h3>用户备注</h3>
              <p>{selected.notes || "尚未添加备注"}</p>
            </section>
          </article>
        </div>
      )}
      {editing && (
        <RecordEditor
          record={editing}
          close={() => setEditing(null)}
          save={(changes) => {
            setWorkspace((current) => ({
              ...current,
              records: current.records.map((item) =>
                item.id === editing.id
                  ? { ...item, ...changes, updatedAt: new Date().toISOString() }
                  : item,
              ),
            }));
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <Modal title="删除研究记录" close={() => setDeleting(null)}>
          <p className="modal-description">
            删除「{deleting.title}」及其备注？来源对话和其他研究记录不受影响。
          </p>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setDeleting(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={() => {
                setWorkspace((current) => ({
                  ...current,
                  records: current.records.filter(
                    (item) => item.id !== deleting.id,
                  ),
                }));
                setDeleting(null);
              }}
            >
              确认删除记录
            </button>
          </div>
        </Modal>
      )}
      {exporting && (
        <RecordExportDialog
          target={{ kind: "record", record: exporting }}
          close={() => setExporting(null)}
        />
      )}
    </section>
  );
}
