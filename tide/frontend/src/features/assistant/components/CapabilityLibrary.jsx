import { useRef, useState } from "react";
import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import SkillEditor from "./SkillEditor.jsx";
import SkillImporter from "./SkillImporter.jsx";
import SkillCard from "./SkillCard.jsx";
import SkillDetails from "./SkillDetails.jsx";
import InstructionLibrary from "./InstructionLibrary.jsx";
import MemoryEditor from "./MemoryEditor";
import { useAgentWorkspace } from "../model/AgentWorkspaceContext";
import { saveSkill } from "../model/workspace";
import { useAgentTasks } from "../model/AgentTasksContext";

export default function CapabilityLibrary({
  active,
  workspace,
  setWorkspace,
  editor,
  setEditor,
  setNotice,
  changeView,
  selectSkillForConversation,
}) {
  const [query, setQuery] = useState("");
  const [importer, setImporter] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [libraryKind, setLibraryKind] = useState("skills");
  const { skillImports } = useAgentWorkspace();
  const controller = useAgentTasks();
  const archiveInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [operationError, setOperationError] = useState("");
  const operate = async (action) => {
    if (busy) return;
    setBusy(true);
    setOperationError("");
    try {
      await action();
    } catch (error) {
      setOperationError(error.message);
    } finally {
      setBusy(false);
    }
  };
  const detailSkill = workspace.skills.find((skill) => skill.id === detailId);
  const keyword = query.trim().toLowerCase();
  const visibleSkills = workspace.skills.filter((skill) =>
    `${skill.name} ${skill.identifier} ${skill.description}`
      .toLowerCase()
      .includes(keyword),
  );
  return (
    <>
      {active && (
        <section className="assistant-skill-library panel" aria-label="能力库">
          {operationError && <p role="alert">{operationError}</p>}
          <input
            ref={archiveInput}
            type="file"
            accept=".zip"
            hidden
            aria-label="导入 ZIP 技能包"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void operate(() => controller.importSkillArchive(file));
            }}
          />
          <div
            className="assistant-resource-tabs"
            role="tablist"
            aria-label="能力类型"
          >
            <button
              role="tab"
              aria-selected={libraryKind === "skills"}
              onClick={() => setLibraryKind("skills")}
            >
              Skill <span>{workspace.skills.length}</span>
            </button>
            <button
              role="tab"
              aria-selected={libraryKind === "documents"}
              onClick={() => setLibraryKind("documents")}
            >
              指令文档 <span>{workspace.documents.length}</span>
            </button>
            {controller.readMemory && (
              <button
                role="tab"
                aria-selected={libraryKind === "memory"}
                onClick={() => setLibraryKind("memory")}
              >
                记忆
              </button>
            )}
          </div>
          {libraryKind === "memory" ? (
            <MemoryEditor />
          ) : libraryKind === "documents" ? (
            <InstructionLibrary />
          ) : (
            <>
              <div className="assistant-library-header">
                <label className="search-field">
                  <Icon name="search" size={16} />
                  <input
                    aria-label="搜索 Skill"
                    placeholder="搜索名称、标识或用途"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <div className="heading-actions">
                  {controller.installOfficialSkill &&
                    !workspace.skills.some(
                      (skill) => skill.identifier === "tqsdk-trading-and-data",
                    ) && (
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() => operate(controller.installOfficialSkill)}
                      >
                        TqSdk 官方 Skill
                      </button>
                    )}
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => {
                      if (controller.importSkillArchive)
                        archiveInput.current?.click();
                      else setImporter({ skill: null });
                      setNotice("");
                    }}
                  >
                    <Icon name="download" size={16} />
                    导入 Skill
                  </button>
                  <button
                    className="button primary"
                    onClick={() => {
                      setEditor({ skill: null });
                      setNotice("");
                    }}
                  >
                    <Icon name="plus" size={16} />
                    新建 Skill
                  </button>
                </div>
              </div>
              {visibleSkills.length ? (
                <div className="assistant-skill-grid">
                  {visibleSkills.map((skill) => (
                    <SkillCard
                      key={skill.id}
                      skill={skill}
                      details={() => {
                        setDetailId(skill.id);
                        setNotice("");
                      }}
                      importState={skillImports.states[skill.id]}
                      edit={() =>
                        skill.source.kind === "created"
                          ? setEditor({ skill })
                          : skill.source.kind === "package"
                            ? setDetailId(skill.id)
                            : setImporter({ skill })
                      }
                      toggle={() =>
                        operate(() =>
                          controller.saveLibrarySkill({
                            ...skill,
                            enabled: !skill.enabled,
                          }),
                        )
                      }
                      remove={() => setDeleting(skill)}
                      select={() => selectSkillForConversation(skill)}
                    />
                  ))}
                </div>
              ) : (
                <div className="assistant-library-empty">
                  <div className="assistant-empty-mark">
                    <Icon name={keyword ? "search" : "layers"} size={34} />
                  </div>
                  <h3>
                    {keyword ? "没有匹配的 Skill" : "你的 Skill 库，从这里开始"}
                  </h3>
                  <p>
                    {keyword
                      ? "换个关键词，或清除筛选查看全部 Skill。"
                      : "定义名称、用途与步骤，在对话中重复使用。"}
                  </p>
                  <button
                    className="button primary"
                    onClick={() =>
                      keyword ? setQuery("") : setEditor({ skill: null })
                    }
                  >
                    {keyword ? "清除搜索" : "新建第一个 Skill"}
                    <Icon name={keyword ? "reset" : "plus"} size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
      {editor && (
        <SkillEditor
          skill={editor.skill}
          skills={workspace.skills}
          close={() => setEditor(null)}
          save={async (skill) => {
            await controller.saveLibrarySkill(skill);
            setEditor(null);
            setQuery("");
            setNotice(`「${skill.name.trim()}」已保存到 Skill 库`);
          }}
        />
      )}
      {importer && (
        <SkillImporter
          canImport={skillImports.canImport}
          skill={importer.skill}
          skills={workspace.skills}
          close={() => setImporter(null)}
          save={(skill) => {
            setWorkspace((current) => saveSkill(current, skill));
            setImporter(null);
            setQuery("");
            changeView("skills");
            setNotice(`「${skill.name}」来源已保存，待导入`);
          }}
        />
      )}
      {detailSkill && (
        <SkillDetails
          key={detailSkill.id}
          skill={detailSkill}
          close={() => setDetailId(null)}
        />
      )}
      {deleting && (
        <Modal
          title="删除 Skill"
          close={() => setDeleting(null)}
          closeLabel="取消删除 Skill"
        >
          <p className="modal-description">
            删除「{deleting.name}」？它也会从已选择的对话中移除。
          </p>
          {operationError && <p role="alert">{operationError}</p>}
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setDeleting(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                operate(async () => {
                  await controller.deleteLibrarySkill(deleting.id);
                  setDeleting(null);
                  setNotice("");
                })
              }
            >
              确认删除 Skill
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
