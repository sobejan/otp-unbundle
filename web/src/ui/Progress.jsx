/** MD3 determinate linear progress indicator. */
export function LinearProgress({ label, value, max, tone = "primary" }) {
  const fraction = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  return (
    <div
      className={`md-linear-progress md-linear-progress--${tone}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div className="md-linear-progress__track" />
      <div className="md-linear-progress__indicator" style={{ "--progress": fraction }} />
    </div>
  );
}

/** MD3 indeterminate circular progress indicator, decorative: pair it with aria-busy. */
export function CircularProgress({ size = "medium" }) {
  return (
    <svg className={`md-circular-progress md-circular-progress--${size}`} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="20" />
    </svg>
  );
}
