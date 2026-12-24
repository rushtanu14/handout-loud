/** The only durations and curves the page uses. CSS has the same curve as `ease-out`. */
export const fade = { duration: 0.2, ease: [0.23, 1, 0.32, 1] } as const;

let keys = false;
addEventListener("keydown", () => void (keys = true), true);
addEventListener("pointerdown", () => void (keys = false), true);
const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Keys are pressed over and over, so what they change must change at once. The same goes for people who asked for less movement. */
export const byKeyboard = () => keys || still.matches;
