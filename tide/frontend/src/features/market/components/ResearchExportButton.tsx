import { useState } from "react";
import { downloadText } from "../../../shared/lib/downloadText";

export default function ResearchExportButton({
  disabled,
  filename,
  createDocument,
}: {
  disabled: boolean;
  filename: string;
  createDocument: () => object;
}) {
  const [error, setError] = useState(false);
  return (
    <div className="futures-export">
      <button
        className="button secondary"
        disabled={disabled}
        onClick={() => {
          try {
            downloadText(
              `${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`,
              JSON.stringify(createDocument(), null, 2),
            );
            setError(false);
          } catch {
            setError(true);
          }
        }}
      >
        导出 JSON
      </button>
      {error && (
        <span role="alert" className="futures-error">
          导出失败，请重试。
        </span>
      )}
    </div>
  );
}
