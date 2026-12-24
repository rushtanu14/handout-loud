// Finds answer blanks and typed math in the words of a block. Used when a file is read and again when a teacher rewords it.
import type { Block, Part, Picture } from './types.ts';

/** A problem with the file or the typed equation, not a bug. Its message is written for the teacher. */
export class NotReadable extends Error {}

export type TextPart = Extract<Part, { type: 'text' }>;
export type Look = Omit<TextPart, 'type' | 'text'>;
/** Words next to each other that look the same are one part. */
export const sameLook = (a: Look, b: Look) => (['bold', 'italic', 'struck', 'script', 'line', 'href', 'colour', 'mark'] as const).every((key) => (a[key] || 0) === (b[key] || 0));

// Three or more underscores, or a lone pair (so __init__ is left alone), or a dotted line.
// Dashes only after words, because a row of them alone divides the page. "- - - ->" is an arrow.
const LINE = String.raw`_{3,}|_(?:[ \u00a0]_){2,}(?!_)|(?<![\p{L}\p{N}_])__(?![\p{L}\p{N}_])|…{3,}|[.…]{6,}|(?<=[\p{L}\p{N}:=).,?][ \u00a0]*)[-–—](?:[ \u00a0]?[-–—]){3,}(?![ \u00a0]*[-–—>→▶])`;
// A square to write in or tick, drawn or typed as [  ].
const SQUARE = String.raw`[□▢⬜⬚☐]|\[[ \u00a0]+\]|\([ \u00a0]{2,}\)`;
const BLANK = new RegExp(`${LINE}|${SQUARE}`, 'gu');
const LINE_ONLY = new RegExp(LINE, 'gu');
/** Two squares or more, each in front of a word, at the start of a line or a sentence: "□ Yes □ No". That is one choice to make, not a blank for each square. */
export const TICKS = new RegExp(`(?:^\\s*|[.?!:]\\s+)(?:${SQUARE})\\s*\\p{L}.*(?:${SQUARE})\\s*\\p{L}`, 'u');

/** "□ Yes □ No" with nothing asked before the first square. */
export const ONLY_TICKS = new RegExp(`^\\s*(?:${SQUARE})`, 'u');

/** "1." or "b)" with nothing after it. */
export const LONE_LABEL = /^\(?(?:\p{L}|\d{1,3}|[ivx]{1,4})[.):]$/iu;

/** What stands before "□ Yes □ No". */
export const withoutTicks = (text: string) => (TICKS.test(text) ? text.slice(0, text.search(new RegExp(SQUARE, 'u'))) : text);

/** Cuts the answer blanks out of a run of text parts. A blank may be spread over several of them. */
export function cutBlanks(parts: TextPart[], newBlank: () => number, spots: [start: number, end: number][] = []): Part[] {
  const text = parts.map((p) => p.text).join('');
  const found = [...spots, ...Array.from(text.matchAll(TICKS.test(text) ? LINE_ONLY : BLANK), (m): [number, number] => [m.index, m.index + m[0].length])].sort((a, b) => a[0] - b[0]);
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

export const clip = (text: string, words = 10) => {
  const all = text.trim().split(/\s+/);
  return all.length > words ? `${all.slice(0, words).join(' ').replace(/(?<![.,;:])[.,;:]+$/, '')}...` : all.join(' ');
};

const ENGLISH = /^(?:a|i|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we|am)$/i;
const LETTER_RUNS = /\p{L}+/gu;
const mathy = (word: string) =>
  word !== '|' && /^[\p{L}\d.,+\-−*×÷/=<>≤≥≠±^()[\]{}√°π²³|]+$/u.test(word) && (word.match(LETTER_RUNS) ?? []).every((run) => run.length <= 2 || /^(?:sqrt|sin|cos|tan|log)$/.test(run));

/** The first piece of math typed as plain text, with where it starts and ends in the block. */
export function typedMath(parts: Part[]): { text: string; from: [part: number, offset: number]; to: [part: number, offset: number] } | undefined {
  const text = flatText(parts);
  const starts: number[] = [];
  let length = 0;
  let hit: number | undefined;
  for (const p of parts) {
    const before = text.slice(0, length);
    if (hit === undefined && p.type === 'text' && p.script === 'sup' && /(?:(?<!\p{L})\p{L}{1,2}|[\d)])$/u.test(before) && !/^\s*(?:st|nd|rd|th|er|re|e|\d*[+−-])?\s*$/.test(p.text)) hit = length;
    starts.push(length);
    length += p.type === 'text' ? p.text.length : 1;
  }
  const typed = /[\p{L}\d)]\^|(?:sqrt|√)\s?\(|(?<![|\p{L}])\|(?=[-−(\d]|\p{L}{1,2}\b)[^|]{0,30}[\p{L}\d)]\|(?![|\p{L}\d])/u.exec(text);
  if (typed && (hit === undefined || typed.index < hit)) hit = typed.index;
  if (hit === undefined) return;

  const words = Array.from(text.matchAll(/[^\s\uFFFC]+/g), (m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
  const at = words.findIndex((w) => w.end > hit);
  const belongs = (k: number, near: number) => {
    const word = words[k]?.word;
    if (!word || text.slice(Math.min(words[k].end, words[near].end), Math.max(words[k].start, words[near].start)).includes('\uFFFC')) return false;
    return mathy(word.replace(/[;:?!]+$/, '')) && (!ENGLISH.test(word) || /[=+\-−*×÷/<>]$/.test(words[near].word));
  };
  let first = at;
  let last = at;
  while (belongs(first - 1, first) && !/[.,;:?!]$/.test(words[first - 1].word)) first--;
  while (!/[.,;:?!]$/.test(words[last].word) && belongs(last + 1, last)) last++;
  const start = words[first].start;
  const end = words[last].end - (/(?<![.,;:?!])[.,;:?!]+$/.exec(words[last].word)?.[0].length ?? 0);
  const place = (offset: number): [number, number] => {
    const part = starts.findLastIndex((s) => s <= offset);
    return [part, offset - starts[part]];
  };
  const [endPart, endOffset] = place(end - 1);
  return { text: text.slice(start, end), from: place(start), to: [endPart, endOffset + 1] };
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

/** Every text block inside a block, with the path to it. */
export function* textBlocks(blocks: Block[], path: number[] = []): Generator<{ block: Exclude<Block, { kind: 'table' }>; path: number[] }> {
  for (const [i, block] of blocks.entries()) {
    if (block.kind !== 'table') yield { block, path: [...path, i] };
    else for (const [r, row] of block.rows.entries()) for (const [c, cell] of row.entries()) yield* textBlocks(cell, [...path, i, r, c]);
  }
}
