import { useId, useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { validateSkill } from "../model/workspace";
export default function SkillEditor({ skill, skills, save, close }) {
  const [draft, setDraft] = useState(
    skill || { name: "", identifier: "", description: "", instructions: "" },
  );
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const id = useId();
  const change = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const inputProps = (field) => ({
    id: `${id}-${field}`,
    name: field,
    value: draft[field],
    required: true,
    "aria-invalid": Boolean(errors[field]),
    "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
    onChange: (event) => change(field, event.target.value),
  });
  const error = (field) =>
    errors[field] && (
      <span
        className="skill-field-error"
        role="alert"
        id={`${id}-${field}-error`}
      >
        {errors[field]}
      </span>
    );

  return (
    <Modal
      title={skill ? "编辑 Skill" : "新建 Skill"}
      eyebrow="SKILL EDITOR"
      className="skill-editor"
      close={close}
      closeLabel="关闭 Skill 编辑器"
    >
      <form
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          const nextErrors = validateSkill(draft, skills, skill?.id);
          setErrors(nextErrors);
          if (Object.keys(nextErrors).length) {
            event.currentTarget.elements
              .namedItem(Object.keys(nextErrors)[0])
              .focus();
            return;
          }
          try {
            setSaving(true);
            await save({
              ...draft,
              id: skill?.id || crypto.randomUUID(),
              enabled: skill ? skill.enabled : true,
              source: { kind: "created" },
            });
          } catch (error) {
            setErrors({ save: error.message });
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="skill-editor-grid">
          <div className="skill-metadata">
            <div className="skill-field">
              <label htmlFor={`${id}-name`}>Skill 名称</label>
              <input
                {...inputProps("name")}
                maxLength={40}
                placeholder="为这个 Skill 命名"
              />
              {error("name")}
            </div>
            <div className="skill-field">
              <label htmlFor={`${id}-identifier`}>
                Skill 标识 <small>用于引用</small>
              </label>
              <input
                {...inputProps("identifier")}
                maxLength={64}
                placeholder="my-skill"
                autoCapitalize="none"
                spellCheck={false}
              />
              {error("identifier")}
            </div>
            <div className="skill-field">
              <label htmlFor={`${id}-description`}>用途说明</label>
              <textarea
                {...inputProps("description")}
                rows={4}
                maxLength={160}
                placeholder="说明这个 Skill 做什么、什么时候使用"
              />
              {error("description")}
            </div>
          </div>
          <div className="skill-field skill-instructions">
            <label htmlFor={`${id}-instructions`}>
              Skill 指令 <small>纯文本 / Markdown</small>
            </label>
            <textarea
              {...inputProps("instructions")}
              maxLength={12000}
              spellCheck={false}
              placeholder={
                "说明这个 Skill 需要的输入、执行步骤和输出格式。\n\n可以使用 Markdown 组织内容。"
              }
            />
            {error("instructions")}
            <span className="skill-character-count">
              {draft.instructions.length.toLocaleString()} / 12,000
            </span>
          </div>
        </div>
        <div className="modal-footer">
          {errors.save && <p role="alert">{errors.save}</p>}
          <div className="skill-editor-actions">
            <button type="button" className="button secondary" onClick={close}>
              取消
            </button>
            <button type="submit" className="button primary" disabled={saving}>
              保存 Skill
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
