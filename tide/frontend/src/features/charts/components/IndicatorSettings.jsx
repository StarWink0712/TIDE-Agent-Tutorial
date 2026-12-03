import { useId, useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import {
  defaultIndicatorParams,
  parameterGroups,
  validateIndicatorParams,
} from "../model/indicators.js";
export default function IndicatorSettings({ params, apply, close, error }) {
  const [draft, setDraft] = useState(params);
  const [errors, setErrors] = useState({});
  const id = useId();

  return (
    <Modal
      title="指标参数"
      eyebrow="CHART INDICATORS"
      className="indicator-modal"
      close={close}
      closeLabel="关闭指标参数"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const nextErrors = validateIndicatorParams(draft);
          setErrors(nextErrors);
          if (Object.keys(nextErrors).length) {
            event.currentTarget.elements
              .namedItem(Object.keys(nextErrors)[0])
              .focus();
            return;
          }
          apply(
            Object.fromEntries(
              Object.entries(draft).map(([key, value]) => [key, Number(value)]),
            ),
          );
        }}
      >
        <p className="indicator-description">
          周期按当前图表的 K 线根数计算，范围
          2–60。参数应用于所有合约，并随工作区保存。
        </p>
        {error && (
          <p className="indicator-error" role="alert">
            {error}
          </p>
        )}
        <div className="indicator-fields">
          {parameterGroups.map((group) => (
            <fieldset key={group.name}>
              <legend>{group.name}</legend>
              <p>{group.description}</p>
              <div className="indicator-field-row">
                {group.fields.map((field) => (
                  <div className="indicator-field" key={field.key}>
                    <label htmlFor={`${id}-${field.key}`}>{field.label}</label>
                    <input
                      id={`${id}-${field.key}`}
                      name={field.key}
                      type="number"
                      required
                      min={field.min ?? 2}
                      max={field.max ?? 60}
                      step={field.step ?? 1}
                      value={draft[field.key]}
                      aria-invalid={Boolean(errors[field.key])}
                      aria-describedby={
                        errors[field.key]
                          ? `${id}-${field.key}-error`
                          : undefined
                      }
                      onChange={(event) => {
                        setDraft({ ...draft, [field.key]: event.target.value });
                        setErrors({});
                      }}
                    />
                    {errors[field.key] && (
                      <small
                        id={`${id}-${field.key}-error`}
                        className="indicator-error"
                        role="alert"
                      >
                        {errors[field.key]}
                      </small>
                    )}
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setDraft(defaultIndicatorParams);
              setErrors({});
            }}
          >
            恢复默认参数
          </button>
          <div className="indicator-form-actions">
            <button type="button" className="button secondary" onClick={close}>
              取消
            </button>
            <button type="submit" className="button primary">
              应用参数
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
