import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { CandlestickChart, LineChart, BarChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  AxisPointerComponent,
  BrushComponent,
  ToolboxComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { selectionFromBrush } from "../model/selection";
import { windowIndices } from "../model/chartTools";
import AnnotationLayer from "./AnnotationLayer.jsx";
import { markBarIndex } from "../model/accountMarks";
import { useTheme } from "../../../shared/ui/ThemeContext";
import { chartPalettes } from "../model/chartPalette";

echarts.use([
  CandlestickChart,
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  AxisPointerComponent,
  BrushComponent,
  ToolboxComponent,
  CanvasRenderer,
]);
const emptyAnnotations = [];

export default function MarketChart({
  model,
  contract,
  period,
  selecting = false,
  onRangeSelected,
  mode = "pan",
  annotations = emptyAnnotations,
  selectedAnnotationId,
  onDraw,
  onMoveAnnotation,
  onSelectAnnotation,
  viewport,
  onWindowChanged,
  accountMarks = emptyAnnotations,
  onOpenMark,
}) {
  const palette = chartPalettes[useTheme()];
  const container = useRef(null);
  const instance = useRef(null);
  const previousSource = useRef(null);
  const previousTimes = useRef([]);
  const hoverPoint = useRef(null);
  const [geometry, setGeometry] = useState(null);
  const clipId = useId().replaceAll(":", "");
  const currentWindow = (chart, times) => {
    const zoom = chart.getOption()?.dataZoom?.[0];
    if (!zoom || !times.length) return null;
    return {
      startTime:
        times[Math.round(((zoom.start || 0) / 100) * (times.length - 1))],
      endTime:
        times[Math.round(((zoom.end ?? 100) / 100) * (times.length - 1))],
    };
  };
  const refreshAnnotations = useEffectEvent(() => {
    const chart = instance.current;
    const items = annotations.flatMap((annotation) => {
      const indices = annotation.anchors.map((anchor) =>
        model.times.indexOf(anchor.time),
      );
      if (
        annotation.type !== "horizontal" &&
        indices.some((index) => index < 0)
      )
        return [];
      return [
        {
          ...annotation,
          points: annotation.anchors.map((anchor, index) =>
            chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [
              Math.max(0, indices[index]),
              anchor.price,
            ]),
          ),
        },
      ];
    });
    setGeometry({
      width: chart.getWidth(),
      height: model.height,
      mainGrid: model.mainGrid,
      items,
      clipId,
      marks: accountMarks.flatMap((mark) => {
        const index = markBarIndex(mark, model.times, period);
        if (index < 0) return [];
        return [
          {
            ...mark,
            point: chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [
              index,
              mark.price,
            ]),
          },
        ];
      }),
    });
  });
  const handleZoom = useEffectEvent(() => {
    refreshAnnotations();
    const range = currentWindow(instance.current, model.times);
    if (range) onWindowChanged?.(range);
  });
  const toAnchor = (pixel) => {
    const chart = instance.current;
    if (!chart.containPixel({ gridIndex: 0 }, [pixel.x, pixel.y])) return null;
    const [x, y] = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [
      pixel.x,
      pixel.y,
    ]);
    const index = Math.max(0, Math.min(model.times.length - 1, Math.round(x)));
    return {
      time: model.times[index],
      price: Number(
        (Math.round(y / contract.tick) * contract.tick).toFixed(
          contract.decimals,
        ),
      ),
    };
  };
  const handleSelection = useEffectEvent((event) => {
    if (!selecting) return;
    const range = event.areas[0]?.coordRange;
    onRangeSelected(range ? selectionFromBrush(model.times, range) : null);
  });
  const restoreTooltip = () => {
    if (hoverPoint.current)
      instance.current.dispatchAction({
        type: "showTip",
        ...hoverPoint.current,
      });
  };

  useEffect(() => {
    const chart = echarts.init(container.current, null, {
      renderer: "canvas",
    });
    instance.current = chart;
    chart.on("brushEnd", handleSelection);
    chart.on("datazoom", handleZoom);
    const observer = new ResizeObserver(() => {
      chart.resize();
      refreshAnnotations();
      restoreTooltip();
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      chart.off("brushEnd", handleSelection);
      chart.off("datazoom", handleZoom);
      chart.dispose();
    };
  }, []);

  useEffect(() => {
    const chart = instance.current;
    const source = `${contract.id}:${period}:${model.focusKey || ""}`;
    if (previousSource.current !== source || selecting || mode !== "pan")
      hoverPoint.current = null;
    const visible = currentWindow(chart, previousTimes.current);
    const option = { ...model.option };
    option.toolbox = { show: false };
    option.brush = {
      toolbox: [],
      xAxisIndex: 0,
      brushType: "lineX",
      brushMode: "single",
      transformable: false,
      brushStyle: { color: palette.selection, borderColor: palette.line },
      outOfBrush: { colorAlpha: 1 },
    };
    const indices = visible && windowIndices(model.times, visible);
    if (previousSource.current === source && indices) {
      option.dataZoom = option.dataZoom.map((item) => ({
        ...item,
        start: (100 * indices.start) / Math.max(1, model.times.length - 1),
        end: (100 * indices.end) / Math.max(1, model.times.length - 1),
      }));
    }
    option.dataZoom = option.dataZoom.map((item) => ({
      ...item,
      disabled: selecting || mode !== "pan",
    }));
    chart.setOption(option, { notMerge: true });
    chart.dispatchAction({
      type: "takeGlobalCursor",
      key: "brush",
      brushOption: {
        brushType: selecting ? "lineX" : false,
        brushMode: "single",
      },
    });
    chart.resize();
    restoreTooltip();
    previousSource.current = source;
    previousTimes.current = model.times;
    refreshAnnotations();
  }, [model, contract.id, period, selecting, mode, palette]);
  useEffect(() => {
    refreshAnnotations();
  }, [annotations, accountMarks]);
  const applyViewport = useEffectEvent(() => {
    if (!viewport) return;
    const indices = windowIndices(model.times, viewport);
    if (!indices) return;
    instance.current.dispatchAction(
      {
        type: "dataZoom",
        start: (indices.start / Math.max(1, model.times.length - 1)) * 100,
        end: (indices.end / Math.max(1, model.times.length - 1)) * 100,
      },
      { silent: true },
    );
    if (viewport.focusTime !== undefined) {
      const dataIndex = model.times.indexOf(viewport.focusTime);
      if (dataIndex >= 0)
        instance.current.dispatchAction({
          type: "showTip",
          seriesIndex: 0,
          dataIndex,
        });
    }
    refreshAnnotations();
  });
  useEffect(() => {
    applyViewport();
  }, [viewport]);

  return (
    <div className="analysis-plot" style={{ height: model.height }}>
      <div
        ref={container}
        className="market-chart"
        onMouseMove={(event) => {
          if (selecting || mode !== "pan") return;
          const rect = event.currentTarget.getBoundingClientRect();
          hoverPoint.current = {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          };
        }}
        onMouseLeave={() => {
          hoverPoint.current = null;
          instance.current.dispatchAction({ type: "hideTip" });
        }}
        role="img"
        aria-label={`${contract.name} ${period}行情图；副图：${model.panels.map((panel) => panel.title).join("、") || "无"}；支持联动缩放与悬停查看数据`}
      />
      <AnnotationLayer
        key={`${contract.id}:${period}:${mode}`}
        geometry={geometry}
        mode={mode}
        annotations={annotations}
        selectedId={selectedAnnotationId}
        toAnchor={toAnchor}
        onDraw={onDraw}
        onMove={onMoveAnnotation}
        onSelect={onSelectAnnotation}
        times={model.times}
        contract={contract}
      />
      {geometry && accountMarks.length > 0 && (
        <svg
          className="chart-account-marks"
          width={geometry.width}
          height={geometry.height}
          aria-label="账户图表标记"
        >
          <defs>
            <clipPath id={`${clipId}-account`}>
              <rect
                x="18"
                y="20"
                width={Math.max(0, geometry.width - 104)}
                height={geometry.mainGrid.height}
              />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId}-account)`}>
            {geometry.marks.map((mark) => (
              <g
                key={`${mark.kind}:${mark.id}`}
                className={mode === "pan" && onOpenMark ? "interactive" : ""}
                role={onOpenMark ? "button" : "img"}
                tabIndex={mode === "pan" && onOpenMark ? 0 : -1}
                aria-label={mark.label}
                onClick={() => onOpenMark?.(mark)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenMark?.(mark);
                  }
                }}
                fill={mark.direction === "BUY" ? palette.rise : palette.fall}
              >
                <title>{mark.label}</title>
                {mark.kind !== "trade" && (
                  <rect
                    x="18"
                    y={mark.point[1] - 18}
                    width={Math.max(0, geometry.width - 104)}
                    height="22"
                    fill="transparent"
                  />
                )}
                {mark.kind === "trade" ? (
                  <>
                    <circle
                      cx={mark.point[0]}
                      cy={mark.point[1]}
                      r="8"
                      stroke="white"
                      strokeWidth="2"
                    />
                    <text
                      x={mark.point[0]}
                      y={mark.point[1] + 3}
                      textAnchor="middle"
                      fill="white"
                      fontSize="9"
                    >
                      {mark.direction === "BUY" ? "B" : "S"}
                    </text>
                  </>
                ) : (
                  <>
                    <line
                      x1="18"
                      x2={geometry.width - 86}
                      y1={mark.point[1]}
                      y2={mark.point[1]}
                      stroke="currentColor"
                      strokeDasharray={mark.kind === "order" ? "5 4" : "2 2"}
                    />
                    <rect
                      x="23"
                      y={mark.point[1] - 18}
                      width="190"
                      height="18"
                      rx="3"
                      fill={palette.surface}
                    />
                    <text x="27" y={mark.point[1] - 5} fontSize="12">
                      {mark.label}
                    </text>
                  </>
                )}
              </g>
            ))}
          </g>
        </svg>
      )}
      {model.panels.map((panel) => (
        <div
          className="subchart-heading"
          style={{ top: panel.top }}
          key={panel.key}
          aria-label={`${panel.title}最新值`}
        >
          <div>
            <strong>{panel.title}</strong>
            <span>{panel.detail}</span>
          </div>
          <div className="indicator-values">
            {panel.values.map((item) => (
              <span key={item.name} style={{ color: item.color }}>
                {item.name} <b>{item.value}</b>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
