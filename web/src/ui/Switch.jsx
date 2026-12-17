import { useId } from "react";
import { Icon } from "./icons.jsx";

/** MD3 switch: a native checkbox with role="switch", so it keeps keyboard and form behaviour. */
export function Switch({ label, value, onChange, icon = "check" }) {
  const id = useId();
  return (
    <div className="md-switch">
      <span className="md-switch__control">
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="md-switch__input"
          checked={value}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="md-switch__track" aria-hidden="true">
          <span className="md-switch__handle">
            <Icon name={icon} />
          </span>
        </span>
      </span>
      <label className="md-switch__label" htmlFor={id}>
        {label}
      </label>
    </div>
  );
}
