export default function ResearchLineChart({
  points,
  label,
  unit,
  decimals = 0,
  zero = false,
}) {
  const values = points
    .filter((point) => point.value !== null)
    .map((point) => point.value);
  if (!values.length)
    return <p className="futures-empty">没有可绘制的价格。</p>;
  const low = Math.min(...values, ...(zero ? [0] : []));
  const high = Math.max(...values, ...(zero ? [0] : []));
  const padding = (high - low) * 0.1 || 1;
  const min = low - padding;
  const max = high + padding;
  const first = Math.min(...points.map((point) => point.x));
  const last = Math.max(...points.map((point) => point.x));
  const x = (value) =>
    first === last ? 432 : 88 + ((value - first) / (last - first)) * 682;
  const y = (value) => 180 - ((value - min) / (max - min)) * 155;
  const segments = [[]];
  for (const point of points) {
    if (point.value === null) segments.push([]);
    else segments.at(-1).push(`${x(point.x)},${y(point.value)}`);
  }
  return (
    <div className="futures-line-chart">
      <svg viewBox="0 0 800 225" role="img" aria-label={label}>
        <text x="8" y="14">
          {unit}
        </text>
        {[high, (high + low) / 2, low]
          .filter((value, index, list) => list.indexOf(value) === index)
          .map((value) => (
            <g key={value}>
              <line
                x1="88"
                x2="770"
                y1={y(value)}
                y2={y(value)}
                stroke="var(--line)"
                strokeDasharray="4 4"
              />
              <text x="78" y={y(value) + 4} textAnchor="end">
                {value.toFixed(decimals)}
              </text>
            </g>
          ))}
        {zero && (
          <line
            x1="88"
            x2="770"
            y1={y(0)}
            y2={y(0)}
            stroke="var(--line-strong)"
          />
        )}
        {segments.map((segment, index) => (
          <polyline
            key={index}
            points={segment.join(" ")}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
          />
        ))}
        {points
          .filter((point) => point.value !== null)
          .map((point) => (
            <circle
              key={point.x}
              cx={x(point.x)}
              cy={y(point.value)}
              r="3"
              fill="var(--accent)"
            >
              <title>
                {point.label} · {point.value.toFixed(decimals)} {unit}
              </title>
            </circle>
          ))}
        <text x="88" y="212">
          {points[0].label}
        </text>
        <text x="770" y="212" textAnchor="end">
          {points.at(-1).label}
        </text>
      </svg>
    </div>
  );
}
