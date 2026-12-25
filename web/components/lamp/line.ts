// What the start page knows without the engine: the line it plays, and where that line lies in the pictures.
import type { Piece, Spot } from "@/lib/line";
import scene from "./scene.json" with { type: "json" };

const blank: Spot = { key: "blank", path: [], box: { name: "", rows: 0 }, said: "" };
const heard = (pieces: { text: string; look?: string }[]) =>
  pieces.map(({ text, look }): Piece => ({ text, spot: look ? blank : undefined, box: look === "box" ? blank.box : undefined }));

/** The line of question 3 before and after it is fixed. scripts/lamp.ts read it in the app, together with the pictures. */
export const SAYS = { loud: heard(scene.says.loud), fixed: heard(scene.says.fixed) };

/** The part of the printed line that the voice is at, from the letter it has reached. */
export function endOf(at: number, pieces: Piece[]) {
  let end = 0;
  return at < 0 ? undefined : ["from", "blank", "to"][pieces.findIndex(({ text }) => at < (end += text.length))];
}

/**
 * How far the lamp goes for a pointer, counted from the blank. Off the sheet it goes back there. Everything is a share of the
 * picture.
 */
export function reach(
  [x, y]: [x: number, y: number],
  { blank, sheet: [corner, , , foot] }: { blank: number[]; sheet: number[][] },
) {
  const edge = corner[0] + ((y - corner[1]) * (foot[0] - corner[0])) / (foot[1] - corner[1]);
  const on = x > edge && x < 1 && y > 0 && y < 1;
  return on ? [x - blank[0], y - blank[1]] : [0, 0];
}
