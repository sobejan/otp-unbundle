import { useId } from "react";

/**
 * MD3 outlined text field, multi-line. The label rests inside the field and floats onto the
 * outline when the field has focus or a value, in CSS only (:placeholder-shown); the visible
 * placeholder appears once the label has floated.
 */
export function TextArea({ label, supportingText, placeholder = "", value, onChange, rows = 4, ...rest }) {
  const id = useId();
  return (
    <div className="md-text-field">
      <div className="md-text-field__container">
        <textarea
          id={id}
          className="md-text-field__input"
          rows={rows}
          value={value}
          placeholder={placeholder || " "}
          aria-describedby={supportingText ? `${id}-supporting` : undefined}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        />
        <label className="md-text-field__label" htmlFor={id}>
          {label}
        </label>
      </div>
      {supportingText ? (
        <div className="md-text-field__supporting" id={`${id}-supporting`}>
          {supportingText}
        </div>
      ) : null}
    </div>
  );
}
