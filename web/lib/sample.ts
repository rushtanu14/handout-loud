import { boxesOf } from "../../core/boxes.ts";
import { applyFix } from "../../core/fix.ts";
import { review } from "../../core/listen.ts";
import { toPage } from "../../core/page.ts";
import { readDocx } from "../../core/read-docx.ts";
import type { Fix, Problem, ProblemCode, Worksheet } from "../../core/types.ts";
import { listen } from "./heard.ts";

/** One teacher's fixes for the sample worksheet, by what each one mends, in the order they come on the page. */
const MENDS: Partial<Record<ProblemCode, [done: string, fix: (at: Problem) => Fix]>> = {
  "typed-math": [
    "Fixed by typing it as an equation.",
    ({ part }) => ({
      kind: "equation",
      part: part!,
      mathml: "<msup><mi>x</mi><mn>2</mn></msup><mo>−</mo><mn>5</mn><mi>x</mi><mo>+</mo><mn>6</mn><mo>=</mo><mn>0</mn>",
    }),
  ],
  "fake-heading": ["Fixed by making it a heading.", ({ suggest }) => ({ kind: "heading", level: suggest! })],
  "picture-no-description": [
    "Fixed by describing it.",
    ({ part }) => ({
      kind: "describe",
      part: part!,
      text: "Figure 1. Distance in meters against time in seconds. The steep line reaches 3 meters at 2 seconds.",
    }),
  ],
  "needs-colour": [
    "Fixed by rewording the line.",
    ({ part }) => ({ kind: "reword", part: part!, text: "Use the steep line in Figure 1 (red) to find the speed of the cart." }),
  ],
  "equation-picture": [
    "Fixed by typing the equation.",
    ({ part }) => ({ kind: "equation", part: part!, mathml: "<mi>v</mi><mo>=</mo><mfrac><mi>d</mi><mi>t</mi></mfrac>" }),
  ],
};

/** The sample before and after, one row per check, and the student page it becomes. */
export function prepare(bytes: Uint8Array) {
  const before = readDocx(bytes);
  let after: Worksheet = before;
  const rows = Object.entries(MENDS).map(([code, [done, fix]]) => {
    // Looked up again each time, because one fix can move the parts of a line.
    const { path, problem } = find(after, code);
    after = applyFix(after, path, fix(problem));
    return { code, done, at: path[0], why: find(before, code).problem.why };
  });
  const boxes = boxesOf(after.blocks);
  return {
    after,
    page: toPage(after, "Sample worksheet.docx"),
    rows: rows.map(({ code, done, at, why }) => {
      const { block, problems } = review(before).blocks[at];
      return {
        code,
        done,
        why,
        block,
        before: listen(
          at,
          block,
          problems.filter((problem) => problem.code !== "blank"),
          new Map(),
          false,
        ),
        after: listen(at, after.blocks[at], [], boxes, true),
      };
    }),
  };
}

function find(sheet: Worksheet, code: string) {
  for (const { path, problems } of review(sheet).blocks) {
    const problem = problems.find((one) => one.code === code);
    if (problem) return { path, problem };
  }
  throw new Error(`The sample has nothing marked ${code}.`);
}
