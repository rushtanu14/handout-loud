// The one list of what a blind student would still miss. The column, the finish and the start page all count this and nothing
// else, so no worksheet is called ready in one place while something is missing in another.
import { keyLines, type review } from "../../core/listen.ts";
import { hasPlaceToAnswer, withoutSpace } from "../../core/questions.ts";
import type { Block, Problem, Worksheet } from "../../core/types.ts";
import type { Step } from "./desk.ts";
import { keyOf } from "./heard.ts";

export interface Missing {
  /** The number of its line, or -1 for what is in no line, such as the header of the file. */
  line: number;
  problem: Problem;
}

/** Whether the student can answer nothing at all. Where the teacher wants "No boxes here", an empty cell is no place either. */
export const isBare = (blocks: Block[]) => !hasPlaceToAnswer(blocks.filter(({ answer }) => answer !== null));

/** `sheet` is the worksheet with the `steps` in it, and `found` is what core/listen.ts finds in that. */
export function missingIn(sheet: Worksheet, found: ReturnType<typeof review>, steps: Step[]) {
  // What Word hides, and words that nobody can see on the paper, are kept off the page on purpose. The teacher only reads about
  // them.
  const { notes = [], inNoLine = [] } = Object.groupBy(found.file, ({ why }) =>
    /^[^:]* in the file's (?:hidden|white) text:/.test(why) ? "notes" : "inNoLine",
  );
  const bare = isBare(sheet.blocks);
  if (bare) inNoLine.unshift({ code: "no-place", why: "If the student should write something, go to a line and give it a box." });
  const answers = keyLines(sheet.blocks);
  const noBox = new Set(bare ? [] : withoutSpace(sheet.blocks).filter((i) => !answers.has(sheet.blocks[i]))); // a sheet with no box at all is one thing, not one for each line
  const all: Missing[] = [
    ...inNoLine.map((problem) => ({ line: -1, problem })),
    ...found.blocks.flatMap(({ block, problems }, line) => [
      ...problems.flatMap((problem) => (problem.code === "blank" ? [] : [{ line, problem }])), // every blank has its box
      ...(noBox.has(line)
        ? [
            {
              line,
              problem: {
                code: "no-box" as const,
                why: `The student has no box to answer in.${block.kind === "table" ? " Add an empty cell for the answer in Word, save, and open the file again." : ""}`,
              },
            },
          ]
        : []),
    ]),
  ];
  const settled = new Set(
    steps.flatMap(({ path: [line = -1], fix, problem }) => (problem && !fix ? [keyOf(line, problem)] : [])),
  );
  const { missing = [], asIs = [] } = Object.groupBy(all, ({ line, problem }) =>
    settled.has(keyOf(line, problem)) ? "asIs" : "missing",
  );
  /** `asIs` is what the teacher left as it is. That settles it, and the finish still names it. */
  return { missing, asIs, notes };
}

/** What the Word copy still holds and the student page does not, in a sentence for the teacher. */
export function inCopyToo({ keeps = [], elsewhere }: Worksheet): string {
  const things = [...keeps, ...(elsewhere.some(([where]) => /^(?:hidden|white) text$/.test(where)) ? ["hidden words"] : [])];
  return things.length ? ` The ${new Intl.ListFormat("en-US").format(things)} in your file are in the copy too.` : "";
}
