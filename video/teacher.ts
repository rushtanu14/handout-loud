// What the teacher in the film does with the sample worksheet: one press for everything that is certain, and four spots by hand.
import { boxesOf } from "../core/boxes.ts";
import { groupsOf } from "../core/groups.ts";
import { readDocx } from "../core/read-docx.ts";
import type { Fix, Path, Problem, ProblemCode } from "../core/types.ts";

export const SENTENCE = "Two straight lines start at 0. At 2 seconds, the steep one is at 3 meters and the other at 1 meter.";
export const QUESTION = "Use the steep line in the graph to find the speed of the cart.";

/**
 * What is written at each kind of spot. "red line" and "graph on the right" are in one sentence, so the first of the two mends
 * both.
 */
const BY_HAND: Partial<Record<ProblemCode, (part: number) => Fix>> = {
  "picture-no-description": (part) => ({ kind: "describe", part, text: SENTENCE }),
  "needs-colour": (part) => ({ kind: "reword", part, text: QUESTION }),
  "equation-picture": (part) => ({ kind: "equation", part, mathml: "<mi>v</mi><mo>=</mo><mfrac><mi>d</mi><mi>t</mi></mfrac>" }),
};

/** What the teacher writes at a spot. Nothing where an earlier sentence has mended it already. */
export const byHand = ({ code, part }: Problem) => BY_HAND[code]?.(part!);

/** Every fix, in the order in which the app writes them into the copy of the file. */
export function fixes(bytes: Uint8Array): { path: Path; fix: Fix }[] {
  const sheet = readDocx(bytes);
  const { sure, yours } = groupsOf(sheet, boxesOf(sheet.blocks));
  return [
    ...sure.flatMap(({ spots }) => spots.flatMap(({ path, fix }) => (fix ? [{ path, fix }] : []))),
    ...yours.flatMap(({ path, problem }) => {
      const fix = byHand(problem);
      return fix ? [{ path, fix }] : [];
    }),
  ];
}
