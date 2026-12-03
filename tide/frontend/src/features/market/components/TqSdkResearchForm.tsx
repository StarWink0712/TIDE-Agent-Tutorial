import { useState } from "react";
import { Link } from "react-router-dom";
import Icon from "../../../shared/ui/Icon.jsx";
import {
  buildTqSdkResearchPrompt,
  type TqSdkResearchTask,
} from "../model/tqsdkResearchTasks";

export default function TqSdkResearchForm({
  task,
  skillReady,
  prepare,
}: {
  task: TqSdkResearchTask;
  skillReady: boolean;
  prepare(prompt: string): void;
}) {
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  return (
    <form
      className="market-sdk-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (subject.trim() && skillReady)
          prepare(buildTqSdkResearchPrompt(task, subject, details));
      }}
    >
      <div className="market-sdk-output">
        <span>
          <Icon name="book" size={15} />
          {task.output}
        </span>
        <Link to="/assistant?view=skills">
          TqSdk Skill <Icon name="arrow" size={13} />
        </Link>
      </div>
      <label>
        {task.subject}
        <textarea
          value={subject}
          maxLength={1000}
          required
          rows={3}
          placeholder={task.placeholder}
          onChange={(event) => setSubject(event.target.value)}
        />
      </label>
      <label>
        补充要求 / 现有代码
        <textarea
          className="market-sdk-code"
          value={details}
          maxLength={3200}
          rows={7}
          placeholder="可补充现有代码、输出格式或需要保留的逻辑"
          onChange={(event) => setDetails(event.target.value)}
        />
      </label>
      {!skillReady && (
        <p role="status">
          请先在能力库安装并启用 TqSdk Skill。
          <Link to="/assistant?view=skills">前往配置</Link>
        </p>
      )}
      <footer>
        <span>在对话中确认需求并继续</span>
        <button
          className="button primary"
          disabled={!skillReady || !subject.trim()}
          type="submit"
        >
          带入对话 <Icon name="arrow" size={15} />
        </button>
      </footer>
    </form>
  );
}
