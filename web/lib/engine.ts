import base from "speech-rule-engine/lib/mathmaps/base.json" with { type: "json" };
import en from "speech-rule-engine/lib/mathmaps/en.json" with { type: "json" };
import { applyFix, sameBlocks } from "../../core/fix.ts";
import { startSpeech } from "../../core/listen.ts";
import { withoutSpace } from "../../core/questions.ts";
import { readDocx } from "../../core/read-docx.ts";
import type { Block, Path, Worksheet } from "../../core/types.ts";
import type { Kept, Step, Work } from "./desk.ts";

export { cleanPictures } from "./pictures.ts";
export { readDocx };

const rules: Record<string, object> = { base, en };

/**
 * Ready once the words for equations are in place. Left alone, the speech library fetches them from a public server the
 * moment it loads. So every part of the page that uses core/listen.ts must import this file too, and not later.
 */
export const ready = startSpeech({ custom: async (locale: string) => rules[locale] });

/**
 * The worksheet with everything the teacher did to it. The answer to "Choices or parts?" gives all lines of a question their
 * boxes anew, so the boxes that were set line by line go in after it, whichever was done first.
 */
export function withSteps(worksheet: Worksheet, steps: Step[]) {
  const last = ({ fix }: Step) => Number(fix?.kind === "answer-space");
  return steps
    .toSorted((a, b) => last(a) - last(b))
    .reduce((now, { path, fix, problem }) => {
      if (fix) return applyFix(now, path, fix);
      return problem?.code === "answer-key"
        ? { ...now, blocks: now.blocks.with(path[0], { ...now.blocks[path[0]], forAll: true } as Block) }
        : now;
    }, worksheet);
}

/** The steps in which the teacher said that a line needs no box, where the line would be listed without them. */
export function withNoBox(worksheet: Worksheet, steps: Step[]) {
  const none = steps.filter(({ fix }) => fix?.kind === "answer-space" && !fix.lines);
  const listed = none.length
    ? withoutSpace(
        withSteps(
          worksheet,
          steps.filter((step) => !none.includes(step)),
        ).blocks,
      )
    : [];
  return none.filter(({ path }) => listed.includes(path[0]));
}

/** What a fix stands on. Whatever else a later version of this page finds out about a line, the fixes still fit. */
const STANDS_ON = "kind parts type text raw alt mathml rows".split(" ");
/**
 * All that the first version knew of a line. It counted every word of that, so worksheets it kept are only known again by the
 * same words.
 */
const FIRST =
  "kind level list format number text parts title box answer type bold italic struck script line href colour mark raw n id mathml problems alt name inches ole decorative checked crop header names merged rows spans".split(
    " ",
  );

/** What the lines look like to this version of the page, in short. */
export const linesOf = ({ blocks }: Worksheet, names = STANDS_ON) =>
  blocks.map((block) => JSON.stringify(block, names).length).join(" ");

export const UPDATED =
  "This tool was updated since your last visit and reads some lines in another way now. What you did there could not be put back, so check the worksheet once more.";

/**
 * What was done to a kept worksheet, as far as it still fits. After this page is updated some lines can be read in another
 * way. When most of them are, the lines may have moved, and a fix could land on the wrong one.
 */
export function refit(worksheet: Worksheet, work: Work) {
  const was = work.lines.split(" ");
  const [now, first] = [STANDS_ON, FIRST].map((names) =>
    linesOf(worksheet, names)
      .split(" ")
      .flatMap((line, i): [number, number][] => (line === was[i] ? [[i, i]] : [])),
  );
  const same = now.length > first.length ? now : first;
  let back = moved(work, new Map(was.length === worksheet.blocks.length && same.length * 2 >= was.length ? same : []));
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
  const to = ([block, ...rest]: Path): Path => (block === undefined ? [] : [places.get(block)!, ...rest]);
  return {
    // What was done to no line in particular, such as putting in the boxes, holds wherever the lines went. With no line left it
    // goes too.
    steps: steps
      .filter(({ path }) => (path.length ? places.has(path[0]) : places.size))
      .map((step) => ({
        ...step,
        path: to(step.path),
        ...(step.problem && { problem: { ...step.problem, ...(step.problem.at && { at: to(step.problem.at) }) } }),
      })),
    // The name of a spot starts with its line.
    drafts: new Map(
      [...drafts]
        .filter(([spot]) => places.has(parseInt(spot)))
        .map(([spot, draft]) => [spot.replace(/^\d+/, (line) => `${places.get(+line)}`), draft]),
    ),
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
  // Two worksheets made from one template share many lines as well, and then both have to stay.
  const same = share >= 0.75 && all && back.drafts.size === drafts.size;
  const note = [
    id && same && share < 1 && "Most lines are the same, so this one takes its place on the start page.",
    inFile
      ? "The fixes you saved are already in this one."
      : back.steps.length > 0 &&
        (all
          ? "Everything you did is put back."
          : `${back.steps.length} of the ${steps.length} things you did are put back. The other lines, or the lines around them, have changed.`),
    id && !same && "The earlier file is still on the start page, as you left it.",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    ...back,
    id: same ? id : "",
    note: (same && last.note) || (note && `You had ${share === 1 ? "this file" : "a file with this name"} open before. ${note}`),
  };
}
