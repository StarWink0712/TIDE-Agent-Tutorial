export function configStatus(config, unconfigured = "待配置") {
  if (!config) return unconfigured;
  if (!config.enabled) return "已停用";
  return "已保存 · 未测试";
}

export default function ProviderMark({ provider, large = false }) {
  return (
    <span
      className={`provider-mark ${large ? "large" : ""}`}
      style={{ "--provider-color": provider.color }}
    >
      {provider.mark}
    </span>
  );
}
