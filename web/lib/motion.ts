import { useEffect, useState } from "react";

/** The only durations and curves the page uses. CSS has the same curve as `ease-out`. */
export const fade = { duration: 0.2, ease: [0.23, 1, 0.32, 1] } as const;

let keys = false;
addEventListener("keydown", () => void (keys = true), true);
addEventListener("pointerdown", () => void (keys = false), true);
const still = matchMedia("(prefers-reduced-motion: reduce)");
/**
 * Keys are pressed over and over, so what they change must change at once. The same goes for people who asked for less movement.
 */
export const byKeyboard = () => keys || still.matches;

/**
 * For what comes up, or is moved `since` then, right where the teacher pressed. The second half of a double click comes before it
 * is ready.
 */
export function useReady(since?: string) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    const soon = setTimeout(setReady, 600, true);
    return () => clearTimeout(soon);
  }, [since]);
  return ready;
}
