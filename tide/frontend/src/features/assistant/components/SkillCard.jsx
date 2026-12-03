import Icon from "../../../shared/ui/Icon.jsx";
import { isSelectableSkill } from "../model/workspace";
import { skillAvailability, skillCanEnable } from "../model/skillDetails";

export default function SkillCard({
  skill,
  edit,
  toggle,
  remove,
  select,
  details,
  importState,
}) {
  const pending = skill.source.kind !== "created" && !skill.package;
  let source = "自行创建";
  let detail = "Markdown 指令";
  if (skill.source.kind === "local") {
    source = "本地文件";
    detail = `${skill.source.files.length} 个文件`;
  } else if (skill.source.kind === "repository") {
    source = "Git 仓库";
    detail = `${skill.source.url} · ${skill.source.ref || "默认分支"} · ${skill.source.path || "根目录"}`;
  } else if (skill.source.kind === "package") {
    source = skill.source.url ? "官方技能包" : "导入的技能包";
    detail = `${skill.package.files.length} 个文件`;
  }
  const status =
    { loading: "导入中", failed: "导入失败", review: "待确认导入" }[
      importState?.status
    ] || skillAvailability(skill);

  return (
    <article className="assistant-skill-card" aria-label={skill.name}>
      <div className="assistant-skill-card-top">
        <div className="assistant-skill-identity">
          <h3 title={skill.name}>{skill.name}</h3>
          {skill.identifier !== skill.name && (
            <code title={skill.identifier}>{skill.identifier}</code>
          )}
        </div>
        <span className="assistant-draft-badge">{status}</span>
      </div>
      {skill.package?.isSample && (
        <span className="assistant-draft-badge">解析结果样例</span>
      )}
      <p title={skill.description}>{skill.description}</p>
      <div className="assistant-skill-source" title={`${source} · ${detail}`}>
        <strong>{source}</strong>
        <span>{detail}</span>
      </div>
      <div className="assistant-skill-management">
        <button className="text-button" onClick={details}>
          详情
        </button>
        <button className="text-button" onClick={edit}>
          <Icon name="edit" size={14} />
          {skill.source.kind !== "created" ? "查看来源" : "编辑"}
        </button>
        <button className="text-button" onClick={remove}>
          删除
        </button>
        <label>
          <input
            type="checkbox"
            aria-label={`启用 Skill ${skill.name}`}
            checked={skill.enabled}
            disabled={!skillCanEnable(skill)}
            onChange={toggle}
          />
          启用
        </label>
      </div>
      <div className="assistant-skill-card-footer">
        <button
          className="button secondary"
          disabled={!isSelectableSkill(skill)}
          onClick={select}
        >
          {pending ? "等待导入" : "用于当前对话"}
          <Icon name="chevron" size={13} />
        </button>
      </div>
    </article>
  );
}
