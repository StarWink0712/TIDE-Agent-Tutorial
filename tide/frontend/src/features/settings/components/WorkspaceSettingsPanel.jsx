import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";

const categories = [
  {
    id: "alerts",
    name: "行情提醒",
    description: "价格条件、截止时间与启用设置",
  },
  {
    id: "watchlists",
    name: "自选与分组",
    description: "合约、自定义分组和手动顺序",
  },
  { id: "columns", name: "报价表列", description: "可见字段与排列顺序" },
  {
    id: "comparisons",
    name: "对比组合",
    description: "已保存的合约组合、周期与范围",
  },
  {
    id: "spreads",
    name: "价差观察组合",
    description: "A/B 腿顺序、周期与共同样本范围",
  },
  {
    id: "filterPresets",
    name: "常用筛选",
    description: "筛选条件、阈值与排序方式",
  },
  { id: "chart", name: "图表偏好", description: "周期、指标、标注与多图布局" },
  { id: "display", name: "显示偏好", description: "列表密度与研究面板" },
];
export default function WorkspaceSettingsPanel({
  snapshot,
  error,
  blocked,
  saving = false,
  loading = false,
  remote = false,
  reload,
  exportConfig,
  inspectFile,
  applyBackup,
  resetCategory,
}) {
  const [preview, setPreview] = useState(null);
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const [notice, setNotice] = useState("");
  const [skipUnknown, setSkipUnknown] = useState(false);
  const [resetting, setResetting] = useState(null);
  const read = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setReading(true);
    setFileError("");
    setNotice("");
    setPreview(null);
    setSkipUnknown(false);
    try {
      if (file.size > 2 * 1024 * 1024)
        throw new Error("配置文件不能超过 2 MB。");
      const result = inspectFile(await file.text());
      setPreview({ ...result, filename: file.name });
    } catch (failure) {
      setFileError(
        failure instanceof SyntaxError
          ? "无法读取 JSON，请选择有效的配置文件。"
          : failure instanceof Error
            ? failure.message
            : "无法读取配置文件。",
      );
    } finally {
      setReading(false);
    }
  };
  const counts = {
    alerts: `${snapshot.alerts.rules.length} 条规则`,
    watchlists: `${snapshot.market.favorites.length} 个合约 / ${snapshot.market.groups.length} 个分组`,
    columns: `${snapshot.market.columns.filter((item) => item.visible).length} 个数值列`,
    comparisons: `${snapshot.market.comparisons.length} 个组合`,
    spreads: `${snapshot.market.spreads.length} 个组合`,
    filterPresets: `${snapshot.market.filterPresets.length} 组条件`,
    chart: `${snapshot.chart.period} / ${snapshot.chart.annotations.length} 个标注 / ${snapshot.chart.layout.count} 图`,
    display: snapshot.display.compact ? "紧凑列表" : "标准列表",
  };
  return (
    <section className="settings-workspace panel" aria-label="工作区与备份">
      <header>
        <div>
          <span className="eyebrow">WORKSPACE</span>
          <h2>你的工作区</h2>
          <p>
            {remote
              ? "自选与使用偏好保存在本机数据库。"
              : "自选与使用偏好自动保存在此浏览器。"}
          </p>
        </div>
        <Icon name="layers" size={30} />
      </header>
      {(error || fileError) && (
        <p className="settings-config-error" role="alert">
          {fileError || error}
        </p>
      )}
      {(loading || saving) && (
        <p role="status">{loading ? "正在读取工作区…" : "正在保存…"}</p>
      )}
      {reload && (
        <button
          className="text-button"
          disabled={loading || saving}
          onClick={reload}
        >
          重新读取工作区
        </button>
      )}
      {notice && (
        <p className="settings-config-notice" role="status">
          {notice}
        </p>
      )}
      <div className="settings-workspace-sections">
        {categories.map((item) => (
          <div key={item.id}>
            <div>
              <strong>{item.name}</strong>
              <p>{item.description}</p>
            </div>
            <span>{counts[item.id]}</span>
            <button
              className="text-button"
              disabled={blocked || saving || loading}
              onClick={() => {
                setResetting(item);
                setNotice("");
              }}
            >
              恢复默认
            </button>
          </div>
        ))}
      </div>
      <div className="settings-backup">
        <div>
          <h3>配置备份</h3>
          <p>备份包含上方配置，不包含账户、密钥、通知或对话内容。</p>
        </div>
        <div className="settings-backup-actions">
          <button
            className="button secondary"
            disabled={blocked || saving || loading}
            onClick={async () => {
              try {
                await exportConfig();
                setFileError("");
              } catch {
                setFileError("导出失败，请重试。");
              }
            }}
          >
            <Icon name="download" size={16} />
            导出配置
          </button>
          <label className="button primary">
            {reading ? "读取中…" : "导入配置"}
            <input
              type="file"
              aria-label="导入工作区配置"
              accept=".json,application/json"
              disabled={reading || saving || loading}
              onChange={read}
            />
          </label>
        </div>
      </div>
      <footer>
        <button
          className="text-button"
          onClick={() => {
            setResetting({ id: "all", name: "全部工作区配置" });
            setNotice("");
          }}
        >
          恢复全部默认设置
        </button>
      </footer>
      {preview && (
        <Modal
          title="确认导入配置"
          close={() => setPreview(null)}
          closeLabel="取消导入配置"
        >
          <p className="modal-description">{preview.filename}</p>
          <dl className="settings-import-summary">
            <div>
              <dt>替换范围</dt>
              <dd>
                行情提醒、自选与分组、报价表列、对比组合、价差观察组合、常用筛选、图表与显示偏好
              </dd>
            </div>
            <div>
              <dt>自选合约</dt>
              <dd>{preview.sections.market.favorites.length} 个</dd>
            </div>
            <div>
              <dt>分组 / 组合</dt>
              <dd>
                {preview.sections.market.groups.length} /{" "}
                {preview.sections.market.comparisons.length}
              </dd>
            </div>
            <div>
              <dt>价差观察组合</dt>
              <dd>{preview.sections.market.spreads.length} 个</dd>
            </div>
            <div>
              <dt>提醒规则</dt>
              <dd>{preview.sections.alerts.rules.length} 条</dd>
            </div>
            <div>
              <dt>常用筛选</dt>
              <dd>{preview.sections.market.filterPresets.length} 组</dd>
            </div>
            <div>
              <dt>图表标注 / 布局</dt>
              <dd>
                {preview.sections.chart.annotations.length} 个 /{" "}
                {preview.sections.chart.layout.count} 图
              </dd>
            </div>
            <div>
              <dt>配置版本</dt>
              <dd>1</dd>
            </div>
          </dl>
          {preview.unknownSymbols.length > 0 && (
            <div className="settings-import-warning">
              <strong>以下合约当前不可用</strong>
              <p>{preview.unknownSymbols.join("、")}</p>
              <label>
                <input
                  type="checkbox"
                  checked={skipUnknown}
                  onChange={(event) => setSkipUnknown(event.target.checked)}
                />
                跳过这些合约及对应提醒和标注，清空对应图格，移除不完整的对比与价差组合
              </label>
            </div>
          )}
          <p className="modal-description">
            导入将替换当前配置。未导出的更改无法恢复。
          </p>
          {error && (
            <p className="settings-config-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setPreview(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              disabled={
                saving ||
                loading ||
                (preview.unknownSymbols.length > 0 && !skipUnknown)
              }
              onClick={async () => {
                if (await applyBackup(preview)) {
                  setPreview(null);
                  setNotice("配置已导入");
                }
              }}
            >
              确认替换配置
            </button>
          </div>
        </Modal>
      )}
      {resetting && (
        <Modal title="恢复默认设置" close={() => setResetting(null)}>
          <p className="modal-description">
            恢复「{resetting.name}」？此操作会替换该类别的当前配置。
          </p>
          {error && (
            <p className="settings-config-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setResetting(null)}
            >
              取消
            </button>
            <button
              className="button primary"
              disabled={saving || loading}
              onClick={async () => {
                if (await resetCategory(resetting.id)) {
                  setResetting(null);
                  setNotice("已恢复默认设置");
                  setFileError("");
                }
              }}
            >
              确认恢复
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
