// The shapes of what is heard: spots, pieces and stops. Kept apart from heard.ts, so the first page needs no speech engine.
import type { Box } from "../../core/boxes.ts";
import type { Path, Problem } from "../../core/types.ts";

/** A place where a blind student misses something. */
export interface Spot {
  /** Stays the same whatever else is fixed, so an open form stays open and what was typed into it is found again. */
  key: string;
  /** The way to the line it is in, or to the empty cell. Empty for something in the file that is in no line, such as its header. */
  path: Path;
  /** What is wrong there. Missing where only an answer box is missing. */
  problem?: Problem;
  /** Which part of the line, for a blank, a picture or an equation. */
  part?: number;
  /** For a blank inside an equation: which one of them. */
  nth?: number;
  /** Which letters of the line, counted as they stand on the page. */
  letters?: [from: number, to: number];
  /** What is said there, although it does not help. Empty where nothing is said at all. */
  said: string;
}

/** A piece of what is heard. The texts of a line, joined, are what the voice is given. */
export interface Piece {
  text: string;
  spot?: Spot;
  box?: Box;
}

/** What is read in one go: a line, or a row of a table. */
export interface Stop {
  id: string;
  line: number;
  /** Missing for the first words of a table, which tell its size. */
  row?: number;
  pieces: Piece[];
}

export const spoken = (pieces: Piece[]) => pieces.map(({ text }) => text).join("");

/** The answer line of the sample worksheet, as the engine reads it. Kept as text so the first screen needs no engine. */
export const answerLine = (labelled: boolean): Piece[] =>
  ["x equals", " or x equals"].flatMap((text, i) => {
    const name = `Question 1, blank ${i + 1} of 2, after ${text.trim()}`;
    const spot = { key: `blank ${i + 3}`, path: [], letters: [0, 9] as [number, number], said: "" };
    return [{ text }, labelled ? { text: ` ${name}, edit`, box: { name, rows: 0 } } : { text: "", spot }];
  });
