/** MD3 card. variant: filled (surface-container-highest) | outlined. */
export function Card({ variant = "outlined", as: Tag = "div", className = "", children, ...rest }) {
  return (
    <Tag className={`md-card md-card--${variant} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
