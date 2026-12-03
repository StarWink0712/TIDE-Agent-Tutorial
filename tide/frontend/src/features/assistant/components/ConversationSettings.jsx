import Icon from "../../../shared/ui/Icon.jsx";
import Modal from "../../../shared/ui/Modal.jsx";
import { isSelectableSkill } from "../model/workspace";
import { skillAvailability } from "../model/skillDetails";
import { latestContent } from "../model/content";

export default function ConversationSettings({
  skills,
  conversation,
  toggleSkill,
  toolConnections,
  close,
  manage,
  create,
  contents = [],
  openContent,
}) {
  return (
    <Modal title="对话配置" close={close}>
      <div className="assistant-capabilities">
        {contents.length > 0 && (
          <section aria-label="已保存的研究内容">
            <div className="assistant-rail-heading">
              <h2>研究内容</h2>
              <span>{contents.length}</span>
            </div>
            <div className="assistant-capability-list">
              {contents.map((item) => (
                <button
                  key={item.id}
                  className="assistant-capability"
                  onClick={() => openContent(item.id)}
                >
                  <div>
                    <Icon name="book" size={16} />
                    <strong>{latestContent(item).title}</strong>
                    <span>v{latestContent(item).revision}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="assistant-rail-heading">
          <h2>对话 Skill</h2>
          <button className="text-button" onClick={manage}>
            管理
          </button>
        </div>
        {skills.length ? (
          <div className="assistant-capability-list">
            {skills.map((skill) => (
              <button
                key={skill.id}
                className={`assistant-capability ${conversation.skillIds.includes(skill.id) ? "selected" : ""}`}
                aria-pressed={conversation.skillIds.includes(skill.id)}
                aria-label={`选择 Skill ${skill.name}`}
                disabled={!isSelectableSkill(skill)}
                onClick={() => toggleSkill(skill.id)}
              >
                <div>
                  <Icon name="layers" size={16} />
                  <strong>{skill.name}</strong>
                  <span className="assistant-capability-check">
                    <Icon
                      name={
                        conversation.skillIds.includes(skill.id)
                          ? "check"
                          : "plus"
                      }
                      size={13}
                    />
                  </span>
                </div>
                <p>
                  {skill.package?.isSample && "样例 · "}
                  {isSelectableSkill(skill)
                    ? skill.description
                    : skillAvailability(skill)}
                </p>
              </button>
            ))}
          </div>
        ) : (
          <div className="assistant-capabilities-empty">
            <Icon name="layers" size={27} />
            <h3>还没有 Skill</h3>
            <p>创建或导入 Skill，在多个对话中复用。</p>
            <button className="text-button" onClick={create}>
              创建第一个 Skill
              <Icon name="plus" size={14} />
            </button>
          </div>
        )}
        {toolConnections}
      </div>
    </Modal>
  );
}
