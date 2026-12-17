import { useId } from "react";
import { CircularProgress } from "./Progress.jsx";
import { Icon } from "./icons.jsx";

/**
 * MD3 common button. variant: filled | tonal | outlined | text | danger (outlined, error role).
 * With href it renders a link that looks like a button. isLoading swaps the leading icon for a
 * spinner and marks the button busy: MD3 defines no loading state, this is the usual adaptation.
 */
export function Button({
  label,
  variant = "filled",
  icon,
  trailingIcon,
  href,
  isLoading = false,
  isDisabled = false,
  className = "",
  ...rest
}) {
  const classes = `md-button md-button--${variant} state-layer${icon || isLoading ? " has-icon" : ""}${
    trailingIcon ? " has-trailing-icon" : ""
  } ${className}`;
  const content = (
    <>
      {isLoading ? <CircularProgress size="small" /> : icon ? <Icon name={icon} /> : null}
      <span className="md-button__label">{label}</span>
      {trailingIcon ? <Icon name={trailingIcon} /> : null}
    </>
  );
  if (href) {
    return (
      <a className={classes} href={href} {...rest}>
        {content}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={classes}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      {...rest}
    >
      {content}
    </button>
  );
}

/**
 * MD3 standard icon button with a plain tooltip. label names the action for screen readers and
 * is the tooltip text. Pass isSelected to make it a toggle button (aria-pressed), and
 * tooltipAlign="end" for a button that can sit at the right edge of the window.
 */
export function IconButton({
  label,
  icon,
  selectedIcon,
  isSelected,
  tooltip = label,
  tooltipAlign = "center",
  className = "",
  ...rest
}) {
  const tipId = useId();
  const isToggle = isSelected !== undefined;
  return (
    <span className={`tooltip-anchor tooltip-anchor--${tooltipAlign}`}>
      <button
        type="button"
        className={`md-icon-button state-layer ${className}`}
        aria-label={label}
        aria-pressed={isToggle ? isSelected : undefined}
        aria-describedby={tooltip !== label ? tipId : undefined}
        {...rest}
      >
        <Icon name={isToggle && isSelected && selectedIcon ? selectedIcon : icon} />
      </button>
      {/* Shown on hover and keyboard focus. When it repeats the label it is hidden from
          assistive tech, which already reads the label. */}
      <span className="md-tooltip" id={tipId} role="tooltip" aria-hidden={tooltip === label || undefined}>
        {tooltip}
      </span>
    </span>
  );
}
