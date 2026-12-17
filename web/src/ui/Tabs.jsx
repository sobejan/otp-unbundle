import { useId, useRef } from "react";
import { Icon } from "./icons.jsx";

/**
 * MD3 secondary tabs: they switch panes inside a content area (primary tabs are for top-level
 * destinations under the app bar). Follows the ARIA tabs pattern with automatic activation:
 * arrow keys, Home and End move the selection, and only the selected tab is in the tab order.
 */
export function Tabs({ label, tabs, value, onChange, children }) {
  const baseId = useId();
  const listRef = useRef(null);
  const index = tabs.findIndex((t) => t.value === value);

  const select = (i) => {
    const next = tabs[(i + tabs.length) % tabs.length];
    onChange(next.value);
    listRef.current?.querySelector(`[data-value="${next.value}"]`)?.focus();
  };

  const onKeyDown = (e) => {
    const keys = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    select(keys[e.key]);
  };

  return (
    <div className="md-tabs">
      <div className="md-tabs__list" role="tablist" aria-label={label} ref={listRef} onKeyDown={onKeyDown}>
        {tabs.map((tab) => {
          const isSelected = tab.value === value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.value}`}
              aria-controls={`${baseId}-panel`}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              data-value={tab.value}
              className="md-tab state-layer"
              onClick={() => onChange(tab.value)}
            >
              {tab.icon ? <Icon name={tab.icon} /> : null}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
      <div className="md-tabs__panel" role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${value}`}>
        {children}
      </div>
    </div>
  );
}
