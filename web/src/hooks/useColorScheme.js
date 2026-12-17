import { useEffect, useState } from "react";

const QUERY = "(prefers-color-scheme: dark)";

/**
 * The colour scheme: the system's (prefers-color-scheme, followed live) until the user picks
 * one with toggle(). Mirrored to <html data-theme>, which selects the generated MD3 tokens.
 */
export function useColorScheme() {
  const [systemScheme, setSystemScheme] = useState(() => (window.matchMedia?.(QUERY).matches ? "dark" : "light"));
  const [chosen, setChosen] = useState(null);
  const scheme = chosen ?? systemScheme;

  useEffect(() => {
    const mq = window.matchMedia?.(QUERY);
    if (!mq) return undefined;
    const sync = () => setSystemScheme(mq.matches ? "dark" : "light");
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = scheme;
  }, [scheme]);

  return { scheme, toggle: () => setChosen(scheme === "dark" ? "light" : "dark") };
}
