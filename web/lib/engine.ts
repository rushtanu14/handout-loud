import base from "speech-rule-engine/lib/mathmaps/base.json" with { type: "json" };
import en from "speech-rule-engine/lib/mathmaps/en.json" with { type: "json" };
import { applyFix, sameBlocks } from "../../core/fix.ts";
import { startSpeech } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import type { Path, Worksheet } from "../../core/types.ts";
import type { Kept, Step, Work } from "./desk.ts";

export { cleanPictures } from "./pictures.ts";
export { readDocx };

const rules: Record<string, object> = { base, en };

/**
 * Ready once the words for equations are in place. Left alone, the speech library fetches them from a public server the
 * moment it loads. So every part of the page that uses core/listen.ts must import this file too, and not later.
 */
export const ready = startSpeech({ custom: async (locale: string) => rules[locale] });

/** The worksheet with everything the teacher did to it. */
export const withSteps = (worksheet: Worksheet, steps: Step[]) => steps.reduce((now, { path, fix }) => (fix ? applyFix(now, path, fix) : now), worksheet);

/** What the lines look like to this version of the page, in short. */
export const linesOf = ({ blocks }: Worksheet) => blocks.map((block) => JSON.stringify(block, (key, value) => (key === "src" ? undefined : value)).length).join(" ");

export const UPDATED = "This tool was updated since your last visit and reads some lines in another way now. What you did there could not be put back, so check the worksheet once more.";

/**
 * What was done to a kept worksheet, as far as it still fits. After this page is updated some lines can be read in another
 * way. When most of them are, the lines may have moved, and a fix could land on the wrong one.
 */
export function refit(worksheet: Worksheet, work: Work) {
  const [was, now] = [work.lines, linesOf(worksheet)].map((lines) => lines.split(" "));
  const same = now.flatMap((line, i): [number, number][] => (line === was[i] ? [[i, i]] : []));
  let back = moved(work, new Map(was.length === now.length && same.length * 2 >= now.length ? same : []));
  try {
    withSteps(worksheet, back.steps);
  } catch {
    back = moved(work, new Map());
  }
  const all = back.steps.length === work.steps.length && back.drafts.size === work.drafts.size;
  return { ...back, note: all ? undefined : UPDATED };
}

/** What the teacher did to an earlier copy of a file, for the lines that are still the same, at the place they are now. */
function moved({ steps, drafts }: Work, places: Map<number, number>) {
  const to = ([block, ...rest]: Path): Path => [places.get(block)!, ...rest];
  return {
    steps: steps
      .filter(({ path }) => places.has(path[0]))
      .map(({ path, fix, problem }) => ({ path: to(path), fix, ...(problem && { problem: { ...problem, ...(problem.at && { at: to(problem.at) }) } }) })),
    // The name of a spot starts with its line.
    drafts: new Map([...drafts].filter(([spot]) => places.has(parseInt(spot))).map(([spot, draft]) => [spot.replace(/^\d+/, (line) => `${places.get(+line)}`), draft])),
  };
}

/**
 * Finds the earlier copy of a file among the kept worksheets with its name, and what was done to it. Many files are called
 * "Homework.docx", so the lines decide. The file gets the `id` of the earlier one, and with it its place, only when nothing
 * is lost by that. Otherwise both stay.
 */
export function earlier(now: Worksheet, kept: Kept[]) {
  const [last] = kept
    .flatMap((work) => {
      try {
        const was = readDocx(work.bytes);
        const places = sameBlocks(was.blocks, now.blocks);
        return { ...work, ...refit(was, work), places, share: places.size / Math.max(was.blocks.length, now.blocks.length) };
      } catch {
        return []; // this version of the page cannot read it any more, which is no reason to refuse the new file
      }
    })
    .sort((a, b) => b.share - a.share);
  if (!last) return;
  const { id, steps, drafts, places, share } = last;
  const back = moved(last, places);
  // The Word file that was saved here may have the old name now. More of its lines are the way the fixes made them.
  const inFile = sameBlocks(withSteps(readDocx(last.bytes), steps).blocks, now.blocks).size > places.size;
  const all = back.steps.length === steps.length;
  const same = share >= 0.5 && all && back.drafts.size === drafts.size;
  const stays = !same && id;
  let note = "";
  if (back.steps.length || stays || inFile) note = `You had ${same ? "this file" : "a file with this name"} open before.`;
  if (inFile) note += " The fixes you saved are already in this one.";
  else if (back.steps.length) note += all ? " Everything you did is put back." : ` ${back.steps.length} of the ${steps.length} things you did are put back. The other lines have changed.`;
  if (stays) note += " The earlier file is still on the start page, as you left it.";
  return { ...back, id: same ? id : "", note: (same && last.note) || note };
}
