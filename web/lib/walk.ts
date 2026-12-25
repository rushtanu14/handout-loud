// The way through a worksheet with the light off: which line or box comes next, what a key in a box says, and which questions can
// be done that way.
import type { Box, Boxes } from "../../core/boxes.ts";
import { ends } from "../../core/fix.ts";
import { MOST, say } from "../../core/listen.ts";
import { numberOf } from "../../core/marks.ts";
import { FORM_LINE, isApart, startsNew } from "../../core/questions.ts";
import { flatText, textBlocks } from "../../core/text.ts";
import type { Block } from "../../core/types.ts";
import type { Step } from "./desk.ts";
import { listen } from "./heard.ts";
import { spoken, type Stop } from "./line.ts";

/** A line, or a row of a table, or one of the boxes in it. */
export interface Place {
  stop: Stop;
  box?: Box;
}

/** What was typed, under the name of its box. No two boxes have the same name, and it stays while other lines change. */
export type Typed = ReadonlyMap<string, string>;

export const boxesIn = ({ pieces }: Stop) => pieces.flatMap(({ box }) => box ?? []);

/**
 * What is read, from the first line to the last. Where nothing is said, such as at a picture for decoration, there is nothing to
 * stop at.
 */
export const stopsOf = (blocks: Block[], boxes: Boxes) =>
  blocks.flatMap((block, line) => listen(line, block, [], boxes, true)).filter(({ pieces }) => spoken(pieces).trim());

/** The line before. Before the first one there is nothing, so it leads to itself. */
export const lineBefore = (stops: Stop[], { stop }: Place): Place => ({ stop: stops[Math.max(stops.indexOf(stop) - 1, 0)] });

/** Reading on: first through the boxes of this line, then to the next line. Nowhere, when that was the last. */
export function readOn(stops: Stop[], { stop, box }: Place): Place | undefined {
  const boxes = boxesIn(stop);
  const next = boxes[box ? boxes.indexOf(box) + 1 : 0];
  if (next) return { stop, box: next };
  const line = stops[stops.indexOf(stop) + 1];
  return line && { stop: line };
}

/**
 * Where Tab goes: on a line to the next box there is, and in a box to the next one of its question, or the one before. Nowhere,
 * when that was the last.
 */
export function nextBox(stops: Stop[], questions: Question[], { stop, box }: Place, step: 1 | -1): Place | undefined {
  const places = stops.flatMap((stop) => boxesIn(stop).map((box) => ({ stop, box })));
  if (!box) return step > 0 ? places.find((place) => stops.indexOf(place.stop) >= stops.indexOf(stop)) : undefined;
  const its = questions.find(({ boxes }) => boxes.includes(box))?.boxes ?? [];
  const next = its[its.indexOf(box) + step];
  return places.find((place) => place.box === next);
}

/** A voice says nothing for these when they stand alone. The other signs have their names in core/listen.ts. */
const KEYS: Record<string, string> = {
  " ": "space",
  "\n": "new line",
  ".": "dot",
  ",": "comma",
  ":": "colon",
  ";": "semicolon",
  "!": "exclamation mark",
  "?": "question mark",
  "'": "apostrophe",
  '"': "quotation mark",
};

/** What is said after a key: what came into the box, or else what went out of it. */
export function echo(was: string, now: string): string {
  const [front, back] = ends(was, now, (a, b) => a === b);
  const letters = now.slice(front, now.length - back) || was.slice(front, was.length - back);
  return (
    KEYS[letters] ??
    say({ kind: "paragraph", level: 0, list: null, title: false, parts: [{ type: "text", text: letters }] }, { level: MOST })
  );
}

/** A question with a place to answer: from its picture or its number to its last box. */
export interface Question {
  /** "question 3", or "line 12" where the teacher gave no number. Lettered parts belong to the number above them. */
  name: string;
  from: number;
  to: number;
  boxes: Box[];
}

export function questionsOf(blocks: Block[], boxes: Boxes): Question[] {
  const found = new Set<Question>();
  let open: Question | undefined;
  let last = -1; // the last line with a box
  for (const [i, block] of blocks.entries()) {
    const its = listen(i, block, [], boxes, true).flatMap(boxesIn);
    // A picture right above belongs to it, but not one with a box, which is a question itself.
    const start = (name: string): Question => ({
      name,
      from: blocks[i - 1]?.kind === "picture" && last !== i - 1 ? i - 1 : i,
      to: i,
      boxes: [],
    });
    const number = numberOf(blocks, i);
    if (/^\d/.test(number)) open = start(number === "0" ? "the bonus question" : `question ${number}`);
    else if (startsNew(block) || isApart(blocks, i)) open = undefined;
    // "Name: ____ Date: ____" is no question.
    if (!its.length || (!open && block.kind !== "table" && FORM_LINE.test(flatText(block.parts).trim()))) continue;
    const question = open ?? start(`line ${i + 1}`);
    question.to = last = i;
    question.boxes.push(...its);
    found.add(question);
  }
  return [...found];
}

/** The questions that can be done by ear: those without a line where something is still silent. */
export const inTheDark = (questions: Question[], silent: number[]) =>
  questions.filter(({ from, to }) => !silent.some((line) => line >= from && line <= to));

/**
 * The change in which the teacher wrote words for this question: about its picture, or else instead of a color or a place. Only
 * the last change to a line can be taken back.
 */
export function wordsFor({ from, to }: Question, steps: Step[]): Step | undefined {
  const last = Array.from({ length: to - from + 1 }, (_, i) =>
    steps.findLast(({ path, problem }) => problem && path[0] === from + i),
  );
  return ["describe", "reword"].flatMap((kind) => last.findLast((step) => step?.fix?.kind === kind) ?? [])[0];
}

const PICTURE = /\b(?:graph|diagram|chart|map|photo|drawing|figure|picture)\b/i;

const SHOWS = new RegExp(`${PICTURE.source}|\\b(?:image|shape|shown|below|above)\\b`, "i");

/**
 * The question to think of while a picture is described: the nearest line around it that speaks of a picture, or else the next
 * question with a number. In a table nobody knows.
 */
export function questionFor(blocks: Block[], questions: Question[], picture: number): string | undefined {
  if (blocks[picture]?.kind === "table") return;
  const lines = questions.flatMap(({ name, from, to }) =>
    blocks
      .slice(from, to + 1)
      .flatMap((block, i) =>
        block.kind === "table" || block.kind === "picture" ? [] : [{ name, line: from + i, words: say(block) }],
      ),
  );
  const far = ({ line }: { line: number }) => Math.abs(line - picture);
  const near = lines.filter((line) => far(line) < 4 && SHOWS.test(line.words)).sort((a, b) => far(a) - far(b));
  const next = lines.find(({ name, line }) => line > picture && name.includes("question"));
  return (near[0] ?? (next && !blocks.slice(picture + 1, next.line).some(({ kind }) => kind === "heading") ? next : undefined))
    ?.words; // a question of the next section is not about this picture
}

/** What can truly be said once the light is on again. Nothing, when nothing was typed. */
export function whatYouDid(blocks: Block[], questions: Question[], typed: Typed): string | undefined {
  const [question, other] = questions.filter(({ boxes }) => boxes.some(({ name }) => typed.has(name)));
  if (!typed.size) return;
  if (!question || other || !question.boxes.every(({ name }) => typed.has(name)))
    return `You filled ${typed.size === 1 ? "1 box" : `${typed.size} boxes`} without seeing the page.`;
  const lines = Array.from(textBlocks(blocks.slice(question.from, question.to + 1)), ({ block }) => block);
  const shown = lines.some(({ parts }) => parts.some((part) => part.type === "image" && !part.decorative));
  const word = shown && (PICTURE.exec(lines.map(({ parts }) => flatText(parts)).join(" "))?.[0].toLowerCase() ?? "picture");
  return `You answered ${question.name} without seeing the ${word || "page"}.`;
}
