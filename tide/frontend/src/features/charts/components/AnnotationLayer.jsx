import { useState } from "react";
import { shiftedAnchors } from "../model/chartTools";

export default function AnnotationLayer({
  geometry,
  mode,
  annotations,
  selectedId,
  toAnchor,
  onDraw,
  onMove,
  onSelect,
  times,
  contract,
}) {
  const [draft, setDraft] = useState(null);
  const point = (event) => {
    const svg = event.currentTarget.ownerSVGElement || event.currentTarget;
    const bounds = svg.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  const finish = (current) => {
    if (current.kind === "move") {
      if (
        current.start.time === current.end.time &&
        current.start.price === current.end.price
      ) {
        setDraft(null);
        return;
      }
      const anchors =
        current.item.type === "horizontal"
          ? [
              {
                time: current.end.time,
                price: Number(
                  (
                    Math.round(
                      (current.item.anchors[0].price +
                        current.end.price -
                        current.start.price) /
                        contract.tick,
                    ) * contract.tick
                  ).toFixed(contract.decimals),
                ),
              },
            ]
          : shiftedAnchors(
              current.item.anchors,
              current.start,
              current.end,
              times,
              contract.tick,
              contract.decimals,
            );
      onMove({ ...current.item, anchors });
    } else if (
      current.start.time !== current.end.time ||
      current.start.price !== current.end.price
    )
      onDraw("trend", [current.start, current.end]);
    setDraft(null);
  };
  if (!geometry) return null;
  const drawing = ["horizontal", "trend", "text"].includes(mode);
  return (
    <svg
      className={`chart-annotation-layer ${drawing || mode === "edit" ? "interactive" : ""}`}
      width="100%"
      height={geometry.height}
      aria-label="图表标注层"
      tabIndex={drawing || mode === "edit" ? 0 : -1}
      onPointerMove={(event) => {
        if (!draft) return;
        const pixel = point(event);
        const anchor = toAnchor(pixel);
        if (anchor) setDraft({ ...draft, end: anchor, endPixel: pixel });
      }}
      onPointerUp={() => {
        if (
          draft &&
          (draft.kind === "move" ||
            Math.hypot(
              draft.endPixel.x - draft.startPixel.x,
              draft.endPixel.y - draft.startPixel.y,
            ) > 4)
        )
          finish(draft);
      }}
      onPointerCancel={() => setDraft(null)}
    >
      <defs>
        <clipPath id={geometry.clipId}>
          <rect
            x="18"
            y="20"
            width={Math.max(0, geometry.width - 104)}
            height={geometry.mainGrid.height}
          />
        </clipPath>
      </defs>
      {(drawing || mode === "edit") && (
        <rect
          x="18"
          y="20"
          width={Math.max(0, geometry.width - 104)}
          height={geometry.mainGrid.height}
          fill="transparent"
          className="chart-draw-surface"
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.ownerSVGElement.focus({ preventScroll: true });
            const pixel = point(event);
            const anchor = toAnchor(pixel);
            if (!anchor) return;
            if (mode === "edit") {
              onSelect(null);
              return;
            }
            if (mode !== "trend") {
              onDraw(mode, [anchor]);
              return;
            }
            if (draft) {
              finish({ ...draft, end: anchor, endPixel: pixel });
              return;
            }
            event.currentTarget.setPointerCapture(event.pointerId);
            setDraft({
              kind: "draw",
              start: anchor,
              end: anchor,
              startPixel: pixel,
              endPixel: pixel,
            });
          }}
        />
      )}
      <g clipPath={`url(#${geometry.clipId})`}>
        {geometry.items.map((item) => {
          const selected = item.id === selectedId;
          const moving = draft?.kind === "move" && draft.item.id === item.id;
          const translation = moving
            ? `translate(${item.type === "horizontal" ? 0 : draft.endPixel.x - draft.startPixel.x},${draft.endPixel.y - draft.startPixel.y})`
            : undefined;
          const first = item.points[0],
            last = item.points.at(-1);
          const startX = item.type === "horizontal" ? 18 : first[0];
          const endX =
            item.type === "horizontal" ? geometry.width - 86 : last[0];
          return (
            <g
              key={item.id}
              data-annotation-id={item.id}
              className={`chart-annotation ${selected ? "selected" : ""}`}
              transform={translation}
              role="button"
              aria-label={`${item.type === "text" ? "文字" : item.type === "trend" ? "趋势线" : "水平线"}标注 ${item.text}`}
              tabIndex={mode === "edit" ? 0 : -1}
              onKeyDown={(event) => {
                if (mode === "edit" && event.key === "Enter") onSelect(item.id);
              }}
              onPointerDown={(event) => {
                if (mode !== "edit") return;
                event.preventDefault();
                event.stopPropagation();
                const pixel = point(event);
                const anchor = toAnchor(pixel);
                if (!anchor) return;
                onSelect(item.id);
                event.currentTarget.setPointerCapture(event.pointerId);
                setDraft({
                  kind: "move",
                  item: annotations.find(
                    (annotation) => annotation.id === item.id,
                  ),
                  start: anchor,
                  end: anchor,
                  startPixel: pixel,
                  endPixel: pixel,
                });
              }}
            >
              {item.type !== "text" && (
                <>
                  <line
                    x1={startX}
                    y1={first[1]}
                    x2={endX}
                    y2={last[1]}
                    className="chart-annotation-hit"
                    style={{
                      pointerEvents: mode === "edit" ? "stroke" : "none",
                    }}
                  />
                  <line
                    x1={startX}
                    y1={first[1]}
                    x2={endX}
                    y2={last[1]}
                    className="chart-annotation-stroke"
                  />
                </>
              )}
              {item.text && (
                <text
                  x={item.type === "horizontal" ? 26 : first[0] + 6}
                  y={first[1] - 8}
                  style={{ pointerEvents: mode === "edit" ? "all" : "none" }}
                >
                  {item.text}
                </text>
              )}
              {selected &&
                item.points.map(([x, y], index) => (
                  <circle key={index} cx={x} cy={y} r="4" />
                ))}
            </g>
          );
        })}
        {draft?.kind === "draw" && (
          <line
            x1={draft.startPixel.x}
            y1={draft.startPixel.y}
            x2={draft.endPixel.x}
            y2={draft.endPixel.y}
            className="chart-annotation-stroke draft"
          />
        )}
      </g>
    </svg>
  );
}
