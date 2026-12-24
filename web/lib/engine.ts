import base from "speech-rule-engine/lib/mathmaps/base.json";
import en from "speech-rule-engine/lib/mathmaps/en.json";
import { applyFix, sameBlocks, sameParts } from "../../core/fix.ts";
import { startSpeech } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import type { Path, Worksheet } from "../../core/types.ts";
import type { Step } from "./desk.ts";

export { cutPictures } from "./pictures.ts";
export { readDocx };

const rules: Record<string, object> = { base, en };

/**
 * Ready once the words for equations are in place. Left alone, the speech library fetches them from a public server the
 * moment it loads. So every part of the page that uses core/listen.ts must import this file too, and not later.
 */
export const ready = startSpeech({ custom: async (locale: string) => rules[locale] });

/** The worksheet with everything the teacher did to it. */
export const withSteps = (worksheet: Worksheet, steps: Step[]) => steps.reduce((now, { path, fix }) => (fix ? applyFix(now, path, fix) : now), worksheet);

/** What the teacher did to an earlier copy of this file, for the lines that are still the same, at the place they are now. */
export function stepsFor(bytes: Uint8Array, before: Step[], now: Worksheet): { steps: Step[]; note: string } {
  const was = readDocx(bytes).blocks;
  const places = sameBlocks(was, now.blocks);
  const parts = sameParts(was, now.blocks);
  const moved = ([block, ...rest]: Path): Path => [places.get(block)!, ...rest];
  const steps = before
    .filter(({ path }) => places.has(path[0]))
    .map(({ path, fix, problem }) => ({ path: moved(path), fix, ...(problem && { problem: { ...problem, id: parts.get(problem.id!), ...(problem.at && { at: moved(problem.at) }) } }) }));
  const all = steps.length === before.length;
  return { steps, note: `You had this file open before. ${all ? "Everything you did is put back." : `${steps.length} of the ${before.length} things you did are put back. The other lines have changed.`}` };
}
