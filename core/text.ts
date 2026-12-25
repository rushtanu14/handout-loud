// Finds answer blanks and typed math in the words of a block. Used when a file is read and again when a teacher rewords it.
import { LABEL, type Lost, lostSigns } from './signs.ts';
import type { Block, Part, Picture } from './types.ts';

/** A problem with the file or the typed equation, not a bug. Its message is written for the teacher. */
export class NotReadable extends Error {}

export type TextPart = Extract<Part, { type: 'text' }>;
export type Look = Omit<TextPart, 'type' | 'text'>;
/** Words next to each other that look the same are one part. */
export const sameLook = (a: Look, b: Look) => (['bold', 'italic', 'struck', 'script', 'line', 'href', 'colour', 'mark'] as const).every((key) => (a[key] || 0) === (b[key] || 0));

// Three or more underscores, or one or two that touch no letter, digit or quote: "5 + _ = 12", not c_t, a_n, "_" or __init__.
// Or a dotted line, which has more dots than any pause. Word turns every three dots into one "…", so two of those are enough.
// Dashes only after words, because a row of them alone divides the page. "- - - ->" is an arrow.
const LINE = String.raw`_{3,}|_(?:[ \u00a0]_){2,}(?!_)|(?<![\p{L}\p{N}_"“'‘])_(?:[ \u00a0]?_)?(?![\p{L}\p{N}_"”'’])|[.…](?:[ \u00a0]?[.…]){5,}|…(?:[ \u00a0]?…)+\.*|(?<=[\p{L}\p{N}:=).,?][ \u00a0]*)[-–—](?:[ \u00a0]?[-–—]){3,}(?![ \u00a0]*[-–—>→▶])`;
// A square to write in or tick, drawn or typed as [  ].
const SQUARE = String.raw`[□▢⬜⬚☐]|\[[ \u00a0]+\]|\([ \u00a0]{2,}\)`;
// "( )" with one space may only name the brackets ("Put T or F in each ( )."), so it is a blank only before the first word of a line.
const TICK = String.raw`${SQUARE}|\([ \u00a0]\)`;
const BLANK = new RegExp(String.raw`${LINE}|${SQUARE}|\([ \u00a0]\)(?<=(?:^|\n)\P{L}{0,99})`, 'gu');
const LINE_ONLY = new RegExp(LINE, 'gu');
/** "5 ◯ 7     3 cm ◯ 9 cm": <, > or = goes into the circle. Every circle has two numbers of its own, or they are all to tick: "○ 5 ○ 7", "1 ○ 2 ○ 3". */
const COMPARES = /^[^○◯]*\d\s{0,3}(?:\p{L}{1,3}\s{0,3})?(?:[○◯]\s{0,3}[-−.$£€]?\d\S*\s[^○◯]*\d\s{0,3}(?:\p{L}{1,3}\s{0,3})?)*[○◯]\s{0,3}[-−.$£€]?\d[^○◯]*$/u;
/** Two squares or more, each in front of a word, at the start of a line or a sentence: "□ Yes □ No". That is one choice to make, not a blank for each square. */
export const TICKS = new RegExp(`(?:^\\s*|[.?!:]\\s+)(?:${TICK})\\s*\\p{L}.*(?:${TICK})\\s*\\p{L}`, 'u');

/** "□ Yes □ No" with nothing asked before the first square. */
export const ONLY_TICKS = new RegExp(`^\\s*(?:${TICK})`, 'u');

/** "1." or "b)" with nothing after it. */
export const LONE_LABEL = /^\(?(?:\p{L}|\d{1,3}|[ivx]{1,4})[.):]\)?$/iu;

/** What stands before "□ Yes □ No". */
export const withoutTicks = (text: string) => (TICKS.test(text) ? text.slice(0, text.search(new RegExp(TICK, 'u'))) : text);

/** What a row of dots leads to when it is no place to write: "Hamburger ..... $4.50", "The cell ..... 12". Not "Date ..... 2026" or "..... 12 apples". */
export const PRICE_OR_PAGE = /^\s*(?:[$£€]\s?\d+(?:[.,]\d\d)?|(?!(?:19|20)\d\d)\d{1,4}(?:[.,]\d\d)?)\s*(?:$|[\t\n]| {3})/;
/** Whether it does so from the end of some words or of "Chapter 1". "5 ..... 7" is a gap. */
function leads(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 40), start);
  return /[.…–—-]/.test(text[start]) && PRICE_OR_PAGE.test(text.slice(end, end + 24)) && (/\p{L}\p{L}[^\p{L}\d:=+]*$/u.test(before) || LABEL.test(before.replace(/[\d.)]+\s*$/, '')));
}

/** Cuts the answer blanks out of a run of text parts. A blank may be spread over several of them. */
export function cutBlanks(parts: TextPart[], newBlank: () => number, spots: [start: number, end: number][] = []): Part[] {
  const text = parts.map((p) => p.text).join('');
  const signs = [...text.matchAll(TICKS.test(text) ? LINE_ONLY : BLANK), ...(COMPARES.test(text) ? text.matchAll(/[○◯]/g) : [])];
  const found = [...spots, ...signs.map((m): [number, number] => [m.index, m.index + m[0].length]).filter(([start, end]) => !leads(text, start, end))].sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const [start, end] of found) {
    const last = joined.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  const out: Part[] = [];
  let from = 0;
  for (const part of parts) {
    const to = from + part.text.length;
    let at = from;
    for (const [start, end] of joined) {
      if (end <= from || start >= to) continue;
      if (start > at) out.push({ ...part, text: text.slice(at, start) });
      if (start >= from) out.push({ type: 'blank', raw: text.slice(start, end), n: newBlank() });
      at = Math.min(end, to);
    }
    if (at < to) out.push({ ...part, text: text.slice(at, to) });
    from = to;
  }
  return out;
}

/** A web page can show this picture, and nothing that Word hides is still on it. */
export const canShow = (picture: Picture) => !!picture.src && !picture.crop;

/** The text of a block, one character for anything that is not text. */
export const flatText = (parts: Part[]) => parts.map((p) => (p.type === 'text' ? p.text : '\uFFFC')).join('');
/** Where a part starts in that text. */
export const startOf = (parts: Part[], part: number) => flatText(parts.slice(0, part)).length;
/** The part at a place in that text, and how far into the part it is. */
export function placeOf(parts: Part[], at: number): [part: number, offset: number] {
  const part = parts.findIndex((_, k) => startOf(parts, k + 1) > at);
  return [part, at - startOf(parts, part)];
}

export const clip = (text: string, words = 10) => {
  const all = text.trim().split(/\s+/);
  return all.length > words ? `${all.slice(0, words).join(' ').replace(/(?<![.,;:])[.,;:]+$/, '')}...` : all.join(' ');
};
/** The sentence around a place in a line, or the words next to it when that is a long one. */
export function clipAround(text: string, at: number): string {
  const { 0: sentence, index } = Array.from(text.matchAll(/.+?(?:[.?!]+(?=\s)|$)/gsu)).find((m) => m.index + m[0].length > at)!;
  const words = sentence.trim().split(/\s+/);
  const before = sentence.slice(0, at - index).trim().split(/\s+/).length;
  const from = words.length > 10 ? Math.max(0, before - 5) : 0;
  return `${from ? '... ' : ''}${clip(words.slice(from).join(' '))}`;
}

export const ENGLISH = /^(?:a|i|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we|am)$/i;
const LETTER_RUNS = /\p{L}+/gu;
const mathy = (word: string) =>
  word !== '|' && /^[\p{L}\d.,+\-−–*×·⋅÷/=<>≤≥≠±^()[\]{}√°π²³|]+$/u.test(word) && (word.match(LETTER_RUNS) ?? []).every((run) => run.length <= 2 || /^(?:sqrt|sin|cos|tan|log)$/.test(run));

/** A piece of math typed as plain text: its words, and where they start and end, in the whole line and as a part and a place in it. */
export interface TypedMath {
  text: string;
  start: number;
  end: number;
  from: [part: number, offset: number];
  to: [part: number, offset: number];
}

/** Whether every bracket in it has its other half. */
function closes(text: string): boolean {
  let open = 0;
  for (const sign of text) if (sign === '(') open++; else if (sign === ')' && --open < 0) return false;
  return !open;
}

/** All math typed as plain text in a line, from left to right. "a) x^2 b) x^3" are two pieces. */
export function typedMath(parts: Part[]): TypedMath[] {
  const text = flatText(parts);
  const math = parts.map((p) => (p.type !== 'text' ? '\uFFFC' : p.script ? p.text.replace(/\p{L}/gu, (letter) => '0'.repeat(letter.length)) : p.text)).join(''); // a raised letter makes no word with the letter before it
  const hits = [...Array.from(text.matchAll(/(?:sqrt|√)\s?\(/g), (m) => m.index), ...lostSigns(text).flatMap(({ from, words }) => (words.length ? [] : [from]))];
  for (const [k, p] of parts.entries()) {
    const raised = p.type === 'text' && p.script === 'sup' && !/^\s*(?:st|nd|rd|th|er|re|e|\d*[+−-])?\s*$/.test(p.text);
    if (raised && /(?:(?<!\p{L})\p{L}{1,2}|[\d)])$/u.test(text.slice(0, startOf(parts, k)))) hits.push(startOf(parts, k));
  }
  if (!hits.length) return [];

  const words = Array.from(math.matchAll(/[^\s\uFFFC]+/g), (m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
  /** The "b)" in front of a part of the question, but not the end of "(a + b)". And the 2 of "Step 2 - x^2". */
  const isLabel = (k: number) => {
    const before = text.slice(0, words[k].start);
    const open = Array.from(before).reduce((depth, sign) => (sign === '(' ? depth + 1 : sign === ')' && depth ? depth - 1 : depth), 0);
    return (!open && /^\(?(?:\p{L}|\d{1,2})\)$/u.test(words[k].word)) || (/^\d+$/.test(words[k].word) && LABEL.test(before));
  };
  const belongs = (k: number, near: number): boolean => {
    const word = words[k]?.word;
    const between = word && text.slice(Math.min(words[k].end, words[near].end), Math.max(words[k].start, words[near].start));
    if (!word || between!.includes('\uFFFC') || isLabel(k)) return false;
    // A sign alone stands between two things: "= 6s^2" after "Surface area" starts with 6, and in "x^2 = 4 - see page 5" the dash is no minus.
    if (/^[-–+=<>≤≥≠±×·⋅*÷/]$/.test(word)) return belongs(2 * k - near, k) || (k > near ? /^\s*(?:\uFFFC|$)/.test(text.slice(words[k].end)) : /\uFFFC\s*$/.test(text.slice(0, words[k].start)));
    return mathy(word.replace(/[;:?!]+$/, '')) && (!ENGLISH.test(word.replace(/^\(|\)$/g, '')) || /[=+\-−–*×·⋅÷/<>]$/.test(words[near].word));
  };
  const out: TypedMath[] = [];
  let done = -1; // the last word of the piece before
  for (const hit of hits.sort((a, b) => a - b)) {
    const at = words.findIndex((w) => w.end > hit);
    if (at <= done) continue;
    let first = at;
    let last = at;
    while (first - 1 > done && belongs(first - 1, first) && !/[.,;:?!]$/.test(words[first - 1].word)) first--;
    while (!/[.,;:?!]$/.test(words[last].word) && belongs(last + 1, last)) last++;
    done = last;
    let { start } = words[first];
    let end = words[last].end - (/(?<![.,;:?!])[.,;:?!]+$/.exec(words[last].word)?.[0].length ?? 0);
    // Quotes and brackets around the math are no part of it, as in "Volume (in cm³)".
    for (let before = ''; before !== text.slice(start, end); ) {
      before = text.slice(start, end);
      const [inside, left, right] = [before.slice(1, -1), before.slice(1), before.slice(0, -1)];
      if (/^["“”]/.test(before) || (before[0] === '(' && (closes(left) || (before.endsWith(')') && closes(inside))))) start++;
      if (/["“”]$/.test(before) || (before.endsWith(')') && (closes(right) || (before[0] === '(' && closes(inside))))) end--;
    }
    const [endPart, endOffset] = placeOf(parts, end - 1);
    out.push({ text: text.slice(start, end), start, end, from: placeOf(parts, start), to: [endPart, endOffset + 1] });
  }
  return out;
}

/** The words around a part that are reworded together, as [first, one past the last]. A bold or coloured word belongs to its sentence. */
export function wordsAround(parts: Part[], at: number): [from: number, to: number] {
  const plain = (part?: Part) => part?.type === 'text' && !part.script && !part.href;
  let [from, to] = [at, at + 1];
  if (plain(parts[at])) {
    while (plain(parts[from - 1])) from--;
    while (plain(parts[to])) to++;
  }
  return [from, to];
}

/** The signs of a line that are lost on somebody who listens. Brackets with raised letters or a link between them are left out, because no words can take their place. */
export const lostIn = (parts: Part[]): Lost[] =>
  lostSigns(flatText(parts)).filter(({ from, to, words }) => !words.length || placeOf(parts, to - 1)[0] < wordsAround(parts, placeOf(parts, from)[0])[1]);

/** Every text block inside a block, with the path to it. */
export function* textBlocks(blocks: Block[], path: number[] = []): Generator<{ block: Exclude<Block, { kind: 'table' }>; path: number[] }> {
  for (const [i, block] of blocks.entries()) {
    if (block.kind !== 'table') yield { block, path: [...path, i] };
    else for (const [r, row] of block.rows.entries()) for (const [c, cell] of row.entries()) yield* textBlocks(cell, [...path, i, r, c]);
  }
}
