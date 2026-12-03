import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import { marketTime } from "../../../shared/lib/formatTime";
export default function AnnotationEditor({
  annotation,
  contract,
  save,
  close,
}) {
  const [text, setText] = useState(annotation.text);
  const [prices, setPrices] = useState(
    annotation.anchors.map((anchor) => String(anchor.price)),
  );
  const [error, setError] = useState("");
  return (
    <Modal
      title="编辑图表标注"
      close={close}
      className="chart-annotation-editor"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (annotation.type === "text" && !text.trim()) {
            setError("请输入标注文字。");
            return;
          }
          const values = prices.map(Number);
          if (
            prices.some((price) => !price.trim()) ||
            values.some(
              (price) =>
                !Number.isFinite(price) ||
                Math.abs(
                  price / contract.tick - Math.round(price / contract.tick),
                ) > 1e-6,
            )
          ) {
            setError(`价格需为 ${contract.tick} 的整数倍。`);
            return;
          }
          if (
            !(await save({
              ...annotation,
              text: text.trim(),
              anchors: annotation.anchors.map((anchor, index) => ({
                ...anchor,
                price: values[index],
              })),
            }))
          )
            setError("标注未保存，请检查工作区存储。");
        }}
      >
        <div className="chart-annotation-fields">
          <label>
            标注文字
            <input
              value={text}
              maxLength={120}
              onChange={(event) => setText(event.target.value)}
              placeholder={annotation.type === "text" ? "输入文字" : "可选说明"}
            />
          </label>
          {annotation.anchors.map((anchor, index) => (
            <label key={index}>
              锚点 {index + 1} · {marketTime(anchor.time)}
              <input
                aria-label={`锚点 ${index + 1} 价格`}
                inputMode="decimal"
                value={prices[index]}
                onChange={(event) =>
                  setPrices((current) =>
                    current.map((value, at) =>
                      index === at ? event.target.value : value,
                    ),
                  )
                }
              />
            </label>
          ))}
          {error && (
            <p role="alert" className="chart-tool-error">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="button secondary" onClick={close}>
            取消
          </button>
          <button type="submit" className="button primary">
            保存标注
          </button>
        </div>
      </form>
    </Modal>
  );
}
