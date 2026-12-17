import { useEffect, useState } from "react";

const TICK_MS = 1000;

/** The current time in ms, updated every second (drives the live codes and countdowns). */
export function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}
