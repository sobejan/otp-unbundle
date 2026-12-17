import { IconButton } from "./Button.jsx";
import { Icon } from "./icons.jsx";

const ICONS = { info: "shield_lock", warning: "warning", error: "error" };

/**
 * An inline message on a tonal container. MD3 has no banner component; this keeps to its colour
 * roles (secondary, error, and the harmonised warning custom colour) and shape scale.
 */
export function Callout({ tone = "info", title, description, onDismiss, dismissLabel = "Dismiss" }) {
  return (
    <div className={`md-callout md-callout--${tone}`} role={tone === "error" ? "alert" : undefined}>
      <Icon name={ICONS[tone]} className="md-callout__icon" />
      <div className="md-callout__text">
        <p className="md-callout__title">{title}</p>
        {description ? <p className="md-callout__description">{description}</p> : null}
      </div>
      {onDismiss ? <IconButton label={dismissLabel} icon="close" className="md-callout__close" onClick={onDismiss} /> : null}
    </div>
  );
}
