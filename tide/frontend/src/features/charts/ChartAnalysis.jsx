import IndicatorSettings from "./components/IndicatorSettings.jsx";
import IndicatorMenu from "./components/IndicatorMenu.jsx";
import { useEffect, useMemo, useState } from "react";
import Icon from "../../shared/ui/Icon.jsx";
import MarketChart from "./components/MarketChart.jsx";
import { periods } from "./model/periods.js";
import { buildChartModel } from "./model/chartModel.js";
import { marketTime } from "../../shared/lib/formatTime";
import { useCandleResource } from "./model/CandleResource";
import DataState from "../../shared/ui/DataState.jsx";
import Modal from "../../shared/ui/Modal.jsx";
import DateTools from "./components/DateTools.jsx";
import AnnotationEditor from "./components/AnnotationEditor.jsx";
import { useChartHistory } from "./model/ChartHistory";
import { useHistoryRange } from "./model/HistoryRange";
import { useChartSettings } from "./model/ChartSettingsContext";
import { windowIndices } from "./model/chartTools";
import { useTheme } from "../../shared/ui/ThemeContext";
import { chartPalettes } from "./model/chartPalette";

export default function ChartAnalysis({
  contract,
  period,
  setPeriod,
  settings,
  setSettings,
  dataSource,
  evidence,
  clearEvidence,
  askRange,
  analyze,
  linkedViewport,
  onWindowChanged,
  accountMarks,
  onOpenMark,
  fitHeight = false,
}) {
  const palette = chartPalettes[useTheme()];
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState("pan");
  const [tools, setTools] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [annotationDraft, setAnnotationDraft] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [viewport, setViewport] = useState(null);
  const [selection, setSelection] = useState(null);
  const [question, setQuestion] = useState("");
  const [plotElement, setPlotElement] = useState(null);
  const [plotHeight, setPlotHeight] = useState(null);
  useEffect(() => {
    if (!fitHeight || !plotElement) return;
    const observer = new ResizeObserver(([entry]) => {
      setPlotHeight(Math.round(entry.contentRect.height));
    });
    observer.observe(plotElement);
    return () => observer.disconnect();
  }, [fitHeight, plotElement]);
  const chart = useChartSettings();
  const annotations = useMemo(
    () =>
      chart.annotations.filter(
        (item) => item.symbol === contract.id && item.period === period,
      ),
    [chart.annotations, contract.id, period],
  );
  const selectedAnnotation = annotations.find((item) => item.id === selectedId);
  const selecting = mode === "select";
  useEffect(() => {
    if (mode === "pan") return;
    const cancel = (event) => {
      if (event.key !== "Escape" || event.target.closest("dialog")) return;
      event.stopPropagation();
      setMode("pan");
      setSelection(null);
      setSelectedId(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [mode]);
  const resource = useCandleResource(dataSource, contract, period);
  const history = useChartHistory(resource.packet?.data, contract, period);
  const historyRange = useHistoryRange(contract.id, period);
  const candles = historyRange.result?.packet.data ?? history.candles;
  const effectiveViewport =
    linkedViewport && (!viewport || linkedViewport.id !== viewport.id)
      ? linkedViewport
      : viewport;
  const outsideRange =
    effectiveViewport &&
    candles.length > 0 &&
    !windowIndices(
      candles.map((item) => item.time),
      effectiveViewport,
    );
  const partialRange =
    effectiveViewport &&
    candles.length > 0 &&
    !outsideRange &&
    (effectiveViewport.startTime < candles[0].time ||
      effectiveViewport.endTime > candles.at(-1).time);
  const requestViewport = (range) => {
    setViewport(range);
    onWindowChanged?.(range);
  };
  const returnLatest = () => {
    historyRange.reset();
    setSelection(null);
    const times = history.candles.map((item) => item.time);
    if (times.length) {
      requestViewport({
        id: crypto.randomUUID(),
        startTime: times[Math.max(0, times.length - 60)],
        endTime: times.at(-1),
      });
    } else setViewport(null);
  };
  const changeMode = (next) => {
    setMode(next);
    setSelection(null);
  };
  const saveAnnotation = async (annotation) => {
    const saved = await chart.changeAnnotations(
      contract.id,
      period,
      (items) => [
        ...items.filter((item) => item.id !== annotation.id),
        annotation,
      ],
    );
    if (saved) {
      setSelectedId(annotation.id);
      setAnnotationDraft(null);
      setMode("edit");
      setNotice("");
    } else setNotice("标注未保存，请检查工作区存储。");
    return saved;
  };
  const model = useMemo(() => {
    if (!candles?.length) return null;
    return buildChartModel(
      candles,
      contract,
      period,
      settings,
      evidence,
      palette,
      fitHeight ? plotHeight : null,
    );
  }, [
    candles,
    contract,
    period,
    settings,
    evidence,
    palette,
    fitHeight,
    plotHeight,
  ]);
  const toggle = (key) =>
    setSettings((current) => ({
      ...current,
      enabled: { ...current.enabled, [key]: !current.enabled[key] },
    }));
  let overlayHint =
    period === "分时"
      ? "分时模式不叠加 MA / BOLL，副图按分钟数据计算"
      : "主图指标已关闭";
  if (!model) overlayHint = "当前周期暂无行情样本";

  return (
    <div className={`chart-analysis ${fitHeight ? "fit-height" : ""}`}>
      <div className="chart-toolbar analysis-toolbar">
        <div className="period-tabs" aria-label="图表周期">
          {periods.map((item) => (
            <button
              key={item}
              className={period === item ? "active" : ""}
              aria-pressed={period === item}
              onClick={() => setPeriod(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="chart-selection-toolbar">
          <IndicatorMenu
            period={period}
            settings={settings}
            toggle={toggle}
            edit={() => {
              setNotice("");
              setEditing(true);
            }}
          />
          <button
            className={`button secondary ${tools === "date" ? "selected" : ""}`}
            aria-expanded={tools === "date"}
            onClick={() => setTools(tools === "date" ? null : "date")}
          >
            日期
          </button>
          <button
            className={`button secondary ${tools === "draw" ? "selected" : ""}`}
            aria-expanded={tools === "draw"}
            onClick={() => {
              setTools(tools === "draw" ? null : "draw");
              changeMode("pan");
            }}
          >
            画线
          </button>
          <button
            className={`button secondary ${selecting ? "selected" : ""}`}
            aria-pressed={selecting}
            disabled={!model}
            onClick={() => {
              changeMode(selecting ? "pan" : "select");
            }}
          >
            <Icon name="chat" size={14} />
            {selecting ? "退出选区" : "选区提问"}
          </button>
          {analyze && (
            <button
              className="button secondary"
              disabled={!model}
              onClick={() => analyze(candles)}
            >
              分析本图
            </button>
          )}
        </div>
      </div>
      {tools === "date" && (
        <DateTools
          times={model?.times || []}
          period={period}
          history={history}
          range={historyRange}
          onRangeLoaded={(result) => {
            setSelection(null);
            const samples = result.packet.data;
            if (samples.length)
              requestViewport({
                id: crypto.randomUUID(),
                startTime: samples[0].time,
                endTime: samples.at(-1).time,
              });
            else setViewport(null);
          }}
          onReturnLatest={returnLatest}
          requestViewport={requestViewport}
        />
      )}
      {historyRange.result && (
        <div className="chart-history-snapshot" role="status">
          <span>
            历史区间 · {marketTime(historyRange.result.start)} 至{" "}
            {marketTime(historyRange.result.end)}（不含）
          </span>
          <button className="text-button" onClick={returnLatest}>
            返回实时
          </button>
        </div>
      )}
      {tools === "draw" && (
        <div className="chart-drawing-tools" role="group" aria-label="画线工具">
          {[
            ["pan", "平移"],
            ["horizontal", "水平线"],
            ["trend", "趋势线"],
            ["text", "文字"],
            ["edit", "选择标注"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={`button secondary ${mode === value ? "selected" : ""}`}
              aria-pressed={mode === value}
              disabled={!model || outsideRange}
              onClick={() => changeMode(value)}
            >
              {label}
            </button>
          ))}
          <button
            className="text-button"
            disabled={!selectedAnnotation}
            onClick={() => setAnnotationDraft(selectedAnnotation)}
          >
            编辑标注
          </button>
          <button
            className="text-button"
            disabled={!selectedAnnotation}
            onClick={() => {
              setNotice("");
              setDeleting(true);
            }}
          >
            删除标注
          </button>
          <button
            className="text-button"
            disabled={!chart.canUndo(contract.id, period)}
            onClick={() => chart.undoAnnotations(contract.id, period)}
          >
            撤销
          </button>
        </div>
      )}
      {selecting && (
        <div
          className="chart-selection-form"
          role="region"
          aria-label="图表选区提问"
        >
          <p role="status">
            {selection
              ? `已选择 ${selection.count} 根样本：${marketTime(selection.startTime)} 至 ${marketTime(selection.endTime)}`
              : "尚未选择有效区间，请在下方主图横向拖选。"}
          </p>
          <div>
            <input
              aria-label="选区问题"
              placeholder="这段价格、成交和持仓如何变化？"
              maxLength={6000}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <button
              className="button primary"
              disabled={!selection}
              onClick={() => {
                askRange(
                  selection.startTime,
                  selection.endTime,
                  question.trim() || "这段价格、成交和持仓如何变化？",
                  candles,
                );
                setMode("pan");
                setSelection(null);
                setQuestion("");
              }}
            >
              带选区分析
            </button>
          </div>
        </div>
      )}
      {evidence && model && (
        <div className="chart-evidence-banner" role="status">
          <Icon name="eye" size={15} />
          <span>
            {model.evidenceCount
              ? `已定位：${evidence.title} · ${model.evidenceCount} 根样本，阴影为分析区间`
              : "当前图表不包含该研究区间，请重新获取对应历史数据。"}
          </span>
          <button onClick={clearEvidence}>清除标记</button>
        </div>
      )}
      {partialRange && (
        <p className="chart-coverage-note" role="status">
          本图数据仅覆盖 {marketTime(candles[0].time)} 至{" "}
          {marketTime(candles.at(-1).time)}，显示与目标时间的交集。
        </p>
      )}
      <div className="analysis-legend" aria-label="主图指标最新值">
        <span className="legend-label">
          {historyRange.result ? "区间末值" : "最新值"}
        </span>
        {model?.overlays.length ? (
          model.overlays.map((item, index) => (
            <span style={{ color: item.color }} key={`${item.name}-${index}`}>
              {item.name} <b>{item.value}</b>
            </span>
          ))
        ) : (
          <span className="indicator-hint">{overlayHint}</span>
        )}
      </div>
      <DataState
        resource={
          historyRange.result
            ? {
                packet: historyRange.result.packet,
                pending: false,
                error: null,
              }
            : resource
        }
        title="图表数据"
        empty={candles?.length === 0}
        emptyMessage={
          historyRange.result
            ? "该区间没有返回可绘制的行情数据。"
            : "当前周期暂无行情数据，无法绘制图表。"
        }
      >
        <div
          className="chart-container analysis-container"
          ref={setPlotElement}
          style={
            fitHeight
              ? { minHeight: 240 + (model?.panels.length ?? 0) * 72 }
              : undefined
          }
        >
          {outsideRange ? (
            <div className="chart-empty" role="status">
              该时间范围暂无数据
            </div>
          ) : model ? (
            <MarketChart
              accountMarks={accountMarks}
              onOpenMark={onOpenMark}
              model={model}
              contract={contract}
              period={period}
              selecting={selecting}
              onRangeSelected={setSelection}
              mode={mode}
              annotations={annotations}
              selectedAnnotationId={selectedId}
              onSelectAnnotation={setSelectedId}
              onMoveAnnotation={saveAnnotation}
              onDraw={(type, anchors) => {
                const annotation = {
                  id: crypto.randomUUID(),
                  symbol: contract.id,
                  period,
                  type,
                  anchors,
                  text: "",
                };
                if (type === "text") setAnnotationDraft(annotation);
                else saveAnnotation(annotation);
              }}
              viewport={effectiveViewport}
              onWindowChanged={(range) =>
                requestViewport({ ...range, id: crypto.randomUUID() })
              }
            />
          ) : (
            <div className="chart-empty" role="status">
              当前周期暂无行情数据，无法绘制图表。
            </div>
          )}
        </div>
      </DataState>
      <div className="chart-footer analysis-footer">
        <span>
          <span className="status-dot muted" />
          指标按当前周期计算
        </span>
        <span>Ctrl + 滚轮缩放 / 底部滑块选区</span>
      </div>
      {notice && (
        <div className="indicator-notice" role="status">
          {notice}
        </div>
      )}
      {editing && (
        <IndicatorSettings
          error={notice}
          params={settings.params}
          close={() => setEditing(false)}
          apply={async (params) => {
            if (!(await setSettings((current) => ({ ...current, params })))) {
              setNotice("指标参数未保存，请检查工作区存储。");
              return;
            }
            setEditing(false);
            setNotice("指标参数已应用");
          }}
        />
      )}
      {annotationDraft && (
        <AnnotationEditor
          annotation={annotationDraft}
          contract={contract}
          save={saveAnnotation}
          close={() => setAnnotationDraft(null)}
        />
      )}
      {deleting && selectedAnnotation && (
        <Modal title="删除图表标注" close={() => setDeleting(false)}>
          {notice && (
            <p className="chart-tool-error" role="alert">
              {notice}
            </p>
          )}
          <p className="modal-description">
            删除选中的标注？删除后可撤销最近一次操作。
          </p>
          <div className="modal-footer">
            <button
              className="button secondary"
              onClick={() => setDeleting(false)}
            >
              取消
            </button>
            <button
              className="button primary"
              onClick={async () => {
                if (
                  await chart.changeAnnotations(contract.id, period, (items) =>
                    items.filter((item) => item.id !== selectedId),
                  )
                ) {
                  setDeleting(false);
                  setSelectedId(null);
                } else setNotice("标注未删除，请检查工作区存储。");
              }}
            >
              确认删除标注
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
