// The shapes of what is heard: spots, pieces and stops. Kept apart from heard.ts, so the first page needs no speech engine.
import type { Box } from "../../core/boxes.ts";
import type { Path, Problem, ProblemCode } from "../../core/types.ts";

/** A place where a blind student misses something. */
export interface Spot {
  /** Stays the same whatever else is fixed, so an open form stays open and what was typed into it is found again. */
  key: string;
  /** The way to the line it is in, or to the empty cell. Empty for something in the file that is in no line, such as its header. */
  path: Path;
  /** What is wrong there, for the teacher to mend. */
  problem?: Problem;
  /** Or the box for an answer that belongs there. */
  box?: Box;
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
  /** Where something is missing, or was missing until its box came. */
  spot?: Spot;
  /** The box that stands there now, so nothing is missing any more. */
  box?: Box;
}

/** What is read in one go: a line, or a row of a table. */
export interface Stop {
  /** "6", or "15.2" for the second row of a table. */
  id: string;
  /** Which line of the worksheet, counted from 0. */
  line: number;
  /** Missing for the first words of a table, which tell its size. */
  row?: number;
  pieces: Piece[];
}

export const spoken = (pieces: Piece[]) => pieces.map(({ text }) => text).join("");
export const spotsIn = (stops: Stop[]) => [...new Set(stops.flatMap(({ pieces }) => pieces.flatMap(({ spot, box }) => (spot && !box ? [spot] : []))))];

/** What each spot is called. */
const SPOT: Record<Exclude<ProblemCode, "blank" | "not-read">, string> = {
  "fake-heading": "Only looks like a heading",
  "picture-no-description": "Picture with no description",
  "equation-picture": "Maybe a picture of an equation",
  "equation-unsure": "Equation that may be heard wrong",
  "typed-math": "Math typed as plain text",
  "needs-colour": "Needs color to follow",
  "needs-position": "Points to a place on the page",
  "needs-look": "Only works by eye",
  "needs-pen": "Needs a pen",
  "table-no-header": "Table with no column names",
  "table-merged": "Joined cells",
  "text-box": "Floating text box",
  "choices-or-parts": "Choices or parts?",
  sign: "Sign that is not said",
  "outside-page": "Not heard",
};
/** The name of the button that stands there. It starts with the words it covers, if there are any. */
export function nameOf({ path, problem, part, said }: Spot) {
  const kind = problem ? SPOT[problem.code as keyof typeof SPOT] : part !== undefined ? "Blank, not heard" : said ? "Empty cell" : "Room for an answer, not heard";
  const where = path.length ? `line ${path[0] + 1}` : /in the file's \w+/.exec(problem!.why);
  return [said.trim(), kind, where].filter(Boolean).join(", ");
}

/** The answer line of the sample worksheet, as the engine reads it. Kept as text so the first screen needs no engine. */
export const answerLine = (labelled: boolean): Piece[] =>
  ["x equals", " or x equals"].flatMap((text, i) => {
    const name = `Question 1, blank ${i + 1} of 2, after ${text.trim()}`;
    const box = { name, rows: 0 };
    const spot = { key: `blank ${i}`, path: [], box, letters: [0, 9] as [number, number], said: "" };
    return [{ text }, labelled ? { text: ` ${name}, edit `, spot, box } : { text: "", spot }];
  });
