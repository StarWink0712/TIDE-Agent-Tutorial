import DataState, { statusTime } from "../../../shared/ui/DataState.jsx";
import { marketTime } from "../../../shared/lib/formatTime";
import "../futures.css";

const availabilityText = {
  "not-published": "数据尚未发布",
  "no-coverage": "当前查询范围没有数据覆盖",
  closed: "所选日期休市，没有当日记录",
};
export const futuresTime = (value) =>
  value?.includes("T") ? marketTime(Date.parse(value)) : value || "—";
export default function FuturesDataView({
  resource,
  title,
  empty = false,
  children,
}) {
  const dataset = resource.packet?.data;
  const unavailable = dataset && dataset.availability !== "available";
  return (
    <>
      {dataset && (
        <div className="futures-source">
          <span>来源 · {dataset.source}</span>
          {dataset.unit && <span>单位 · {dataset.unit}</span>}
          <span>
            {dataset.kind === "term" ? "到期范围" : "覆盖"} ·{" "}
            {futuresTime(dataset.coverage.start)} 至{" "}
            {futuresTime(dataset.coverage.end)}
          </span>
          <span>
            {dataset.retrievedAt
              ? `读取 · ${statusTime(dataset.retrievedAt)}`
              : `更新 · ${statusTime(resource.packet.updatedAt)}`}
          </span>
        </div>
      )}
      <DataState
        resource={resource}
        title={title}
        empty={empty || unavailable}
        emptyMessage={availabilityText[dataset?.availability] || `暂无${title}`}
      >
        {children}
      </DataState>
    </>
  );
}
