import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { IconButton } from "./Button.jsx";

const SnackbarContext = createContext(() => {});
const DURATION_MS = 4000;
const EXIT_MS = 200; // --md-sys-motion-duration-short4

/**
 * MD3 snackbar: one message at a time, auto-dismissed, with a close action. A newer message
 * replaces the current one at once (after its exit motion) instead of waiting behind it. The
 * live region is always mounted so screen readers announce each message as it appears.
 */
export function SnackbarProvider({ children }) {
  const [queue, setQueue] = useState([]);
  const [isLeaving, setLeaving] = useState(false);
  const idRef = useRef(0);
  const leavingRef = useRef(false);
  const current = queue[0];

  const show = useCallback(({ body }) => setQueue((q) => [...q, { id: ++idRef.current, body }]), []);

  const dismiss = useCallback(() => {
    if (leavingRef.current) return; // the timer and the close button can race
    leavingRef.current = true;
    setLeaving(true);
    setTimeout(() => {
      leavingRef.current = false;
      setLeaving(false);
      setQueue((q) => q.slice(1));
    }, EXIT_MS);
  }, []);

  const hasNext = queue.length > 1;
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(dismiss, hasNext ? 0 : DURATION_MS);
    return () => clearTimeout(timer);
  }, [current, hasNext, dismiss]);

  return (
    <SnackbarContext.Provider value={show}>
      {children}
      <div className="md-snackbar-region" role="status" aria-live="polite">
        {current ? (
          <div key={current.id} className={`md-snackbar${isLeaving ? " is-leaving" : ""}`}>
            <span className="md-snackbar__text">{current.body}</span>
            <IconButton label="Close" icon="close" tooltip="Close" className="md-snackbar__close" onClick={dismiss} />
          </div>
        ) : null}
      </div>
    </SnackbarContext.Provider>
  );
}

/** Returns show({ body }). */
export const useSnackbar = () => useContext(SnackbarContext);
