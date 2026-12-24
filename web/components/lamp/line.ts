// What the start page knows without the engine: the line it plays, and where that line lies in the pictures.
import type { Piece } from "@/lib/line";
import type places from "./scene.json";

/** Question 3 of the sample as the engine says it. Nothing is said for its blank. */
export const HEARD: Piece[] = [{ text: "Speed:" }, { text: "", spot: { key: "blank", path: [], box: { name: "", rows: 0 }, said: "" } }, { text: " m slash s" }];

/** The end of the printed line that the voice is at, from the letter it has reached. */
export const endOf = (at: number) => (at < 0 ? undefined : at <= HEARD[0].text.length ? "from" : "to");

/** How far the lamp goes for a pointer, counted from the blank. Off the sheet it goes back there. Everything is a share of the picture. */
export function reach([x, y]: [x: number, y: number], { blank, corner, foot }: (typeof places)["wide"]) {
  const edge = corner[0] + ((y - corner[1]) * (foot[0] - corner[0])) / (foot[1] - corner[1]);
  const on = x > edge && x < 1 && y > 0 && y < 1;
  return on ? [x - blank[0], y - blank[1]] : [0, 0];
}
