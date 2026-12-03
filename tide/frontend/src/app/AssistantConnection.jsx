import { usePreferences } from "../features/settings/model/PreferencesContext";
import {
  ConnectionBadge,
  ConnectionFeedback,
} from "../features/settings/components/ConnectionStatus.jsx";

export default function AssistantConnection() {
  const { defaultProvider } = usePreferences();
  return (
    <div className="assistant-connection" aria-label="助手服务状态">
      <div>
        <span>
          业务服务 <ConnectionBadge id="business" />
        </span>
        <span>
          模型服务 <ConnectionBadge id={`model:${defaultProvider}`} />
        </span>
      </div>
      <ConnectionFeedback id="business" />
      <ConnectionFeedback id={`model:${defaultProvider}`} />
    </div>
  );
}
