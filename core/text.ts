// Finds answer blanks and typed math in the words of a block. Used when a file is read and again when a teacher rewords it.
import { EQUATION, LABEL, type Lost, lostColons, lostDashes, lostSigns, SAID } from './signs.ts';
import type { About, Block, Part, Picture } from './types.ts';

/** A problem with the file or the typed equation, not a bug. Its message is written for the teacher. */
export class NotReadable extends Error {}

export type TextPart = Extract<Part, { type: 'text' }>;
export type Look = Omit<TextPart, 'type' | 'text'>;
/** Words next to each other that look the same are one part. */
export const sameLook = (a: Look, b: Look) =>
  (['bold', 'italic', 'struck', 'script', 'line', 'href', 'colour', 'mark'] as const).every(
    (key) => (a[key] || 0) === (b[key] || 0),
  );

// Three or more underscores, or one or two that touch no letter, digit or quote: "5 + _ = 12", not c_t, a_n, "_" or __init__.
// Or a dotted line, which has more dots than any pause. Word turns every three dots into one "…", so two of those are enough.
// Dashes only after words, because a row of them alone divides the page. "- - - ->" is an arrow.
const LINE = String.raw`_{3,}|_(?:[ \u00a0]_){2,}(?!_)|(?<![\p{L}\p{N}_"“'‘])_(?:[ \u00a0]?_)?(?![\p{L}\p{N}_"”'’])|[.…](?:[ \u00a0]?[.…]){5,}|…(?:[ \u00a0]?…)+\.*|(?<=[\p{L}\p{N}:=).,?][ \u00a0]*)[-–—](?:[ \u00a0]?[-–—]){3,}(?![ \u00a0]*[-–—>→▶])`;
// A square to write in or tick, drawn or typed as [  ].
const SQUARE = String.raw`[□▢⬜⬚☐]|\[[ \u00a0]+\]|\([ \u00a0]{2,}\)`;
// "( )" with one space may only name the brackets ("Put T or F in each ( )."), so it is a blank only before the first word of a
// line.
const TICK = String.raw`${SQUARE}|\([ \u00a0]\)`;
const BLANK = new RegExp(String.raw`${LINE}|${SQUARE}|\([ \u00a0]\)(?<=(?:^|\n)\P{L}{0,99})`, 'gu');
const LINE_ONLY = new RegExp(LINE, 'gu');
/**
 * "5 ◯ 7     3 cm ◯ 9 cm": <, > or = goes into the circle. Every circle has two numbers of its own, or they are all to tick: "○ 5
 * ○ 7", "1 ○ 2 ○ 3".
 */
const COMPARES =
  /^[^○◯]*\d\s{0,3}(?:\p{L}{1,3}\s{0,3})?(?:[○◯]\s{0,3}[-−.$£€]?\d\S*\s[^○◯]*\d\s{0,3}(?:\p{L}{1,3}\s{0,3})?)*[○◯]\s{0,3}[-−.$£€]?\d[^○◯]*$/u;
/**
 * Two squares or more, each in front of a word, at the start of a line or a sentence: "□ Yes □ No". That is one choice to make,
 * not a blank for each square.
 */
export const TICKS = new RegExp(`(?:^\\s*|[.?!:]\\s+)(?:${TICK})\\s*\\p{L}.*(?:${TICK})\\s*\\p{L}`, 'u');

/** "□ Yes □ No" with nothing asked before the first square. */
export const ONLY_TICKS = new RegExp(`^\\s*(?:${TICK})`, 'u');

/** "1." or "b)" with nothing after it. */
export const LONE_LABEL = /^\(?(?:\p{L}|\d{1,3}|[ivx]{1,4})[.):]\)?$/iu;

/** What stands before "□ Yes □ No". */
export const withoutTicks = (text: string) => (TICKS.test(text) ? text.slice(0, text.search(new RegExp(TICK, 'u'))) : text);

/**
 * What a row of dots leads to when it is no place to write: "Hamburger ..... $4.50", "The cell ..... 12". Not "Date ..... 2026"
 * or "..... 12 apples".
 */
export const PRICE_OR_PAGE = /^\s*(?:[$£€]\s?\d+(?:[.,]\d\d)?|(?!(?:19|20)\d\d)\d{1,4}(?:[.,]\d\d)?)\s*(?:$|[\t\n]| {3})/;
/** Whether it does so from the end of some words or of "Chapter 1". "5 ..... 7" is a gap. */
function leads(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 40), start);
  return (
    /[.…–—-]/.test(text[start]) &&
    PRICE_OR_PAGE.test(text.slice(end, end + 24)) &&
    (/\p{L}\p{L}[^\p{L}\d:=+]*$/u.test(before) || LABEL.test(before.replace(/[\d.)]+\s*$/, '')))
  );
}

/** Cuts the answer blanks out of a run of text parts. A blank may be spread over several of them. */
export function cutBlanks(parts: TextPart[], newBlank: () => number, spots: [start: number, end: number][] = []): Part[] {
  const text = parts.map((p) => p.text).join('');
  const signs = [...text.matchAll(TICKS.test(text) ? LINE_ONLY : BLANK), ...(COMPARES.test(text) ? text.matchAll(/[○◯]/g) : [])];
  const found = [
    ...spots,
    ...signs.map((m): [number, number] => [m.index, m.index + m[0].length]).filter(([start, end]) => !leads(text, start, end)),
  ].sort((a, b) => a[0] - b[0]);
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
  return all.length > words
    ? `${all
        .slice(0, words)
        .join(' ')
        .replace(/(?<![.,;:])[.,;:]+$/, '')}...`
    : all.join(' ');
};
/** The sentence around a place in a line, or the words next to it when that is a long one. */
export function clipAround(text: string, at: number): string {
  const { 0: sentence, index } = Array.from(text.matchAll(/.+?(?:[.?!]+(?=\s)(?<!\d\s?\p{Ll}{2,3}\.(?!\s+\p{Lu}))|$)/gsu)).find(
    (m) => m.index + m[0].length > at,
  )!; // not after "3 in."
  const words = sentence.trim().split(/\s+/);
  const before = sentence
    .slice(0, at - index)
    .trim()
    .split(/\s+/).length;
  const from = words.length > 10 ? Math.max(0, before - 5) : 0;
  return `${from ? '... ' : ''}${clip(words.slice(from).join(' '))}`;
}

export const ENGLISH = /^(?:a|i|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we|am)$/i;
const LETTER_RUNS = /\p{L}+/gu;
/** The functions that take a small number, as in "sin² x" and "log₃ 9". */
export const NAMES = 'sin|cos|tan|cot|sec|csc|log|ln';
const LONG = new RegExp(`^(?:sqrt|${NAMES})$`);
const mathy = (word: string) =>
  word !== '|' &&
  /^[\p{L}\d.,+\-−–—*×·⋅÷/=<>≤≥≠±^()[\]{}√°π²³|]+$/u.test(word) &&
  (word.match(LETTER_RUNS) ?? []).every((run) => run.length <= 2 || LONG.test(run));

/**
 * A piece of math typed as plain text: its words, and where they start and end, in the whole line and as a part and a place in
 * it.
 */
export interface TypedMath {
  text: string;
  start: number;
  end: number;
  from: [part: number, offset: number];
  to: [part: number, offset: number];
}

/** Where the first bracket without its other half stands, or -1. */
function lone(text: string): number {
  const open: number[] = [];
  for (let at = 0; at < text.length; at++)
    if (/[([{]/.test(text[at])) open.push(at);
    else if (/[)\]}]/.test(text[at]) && open.pop() === undefined) return at;
  return open[0] ?? -1;
}
const closes = (text: string) => lone(text) < 0;

const SMALL_BESIDE = new RegExp(`(?:(?<!\\p{L})(?:\\p{L}{1,2}|${NAMES}|units?)|[\\d)])$`, 'u'); // "Smith⁴" is a note
const ELEMENT = String.raw`[A-Z][a-z]?\d*`;
/** "H₂O", "2Al₂(SO₄)₃", "CO₂(g)" and "O₂" */
const FORMULA = new RegExp(
  String.raw`^\(?\d*(?:(?:${ELEMENT}|\((?:${ELEMENT})+\)\d*){2,}|(?:[HNOFI]|Cl|Br)2|O3)(?:\((?:s|l|g|aq)\))?\)?$`,
);
/**
 * Where a raised or lowered number or letter starts that makes other math of what stands before it. "9th" and "Ca²⁺" are heard
 * right, and so are "H₂O" and "vitamin B₁₂", but "SO₄²⁻" is heard as "SO42".
 */
function smallMath(parts: Part[]): number[] {
  const text = flatText(parts);
  const lowered = (p: Part, what: RegExp) => p.type === 'text' && p.script === 'sub' && what.test(p.text.trim());
  const chemistry = !parts.some((p) => lowered(p, /^[01]$/)); // but not "P₁V₁"
  return parts.flatMap((p, k) => {
    const at = startOf(parts, k);
    const before = text.slice(0, at);
    if (p.type !== 'text' || !p.script || !SMALL_BESIDE.test(before)) return [];
    if (p.script === 'sup')
      return /^\s*(?:st|nd|rd|th|er|re|e|\d*[-+−–—])?\s*$/.test(p.text) && !(/^\d/.test(p.text) && lowered(parts[k - 1], /\d$/))
        ? []
        : [at];
    const formula = chemistry && FORMULA.test(/[\p{L}\d()]*$/u.exec(before)![0] + /^[\p{L}\d()]*/u.exec(text.slice(at))![0]);
    const name = /(?<![\p{L}\d])\p{Lu}$/u.test(before) && !/[=+×÷·<>≤≥]/.test(text); // "R₂" is heard as "R2"
    return lowered(p, /^(?:\d{1,3}|\p{L}|[\p{L}\d][-−–+][\p{L}\d])$/u) && !formula && !name && !/vitamin/i.test(text) ? [at] : [];
  });
}

/**
 * The pieces of math around some places in a line, from left to right, each with the numbers, signs and single letters beside it.
 * "a) x^2 b) x^3" are two pieces.
 * `math` is the line itself, letter for letter, but with a number where something else counts as one.
 */
function pieces(text: string, math: string, places: number[]): [start: number, end: number][] {
  let [open, read] = [0, 0]; // the brackets open in front of a word
  const words = Array.from(math.matchAll(/[^\s\uFFFC]+/g), ({ 0: word, index: start }) => {
    for (; read < start; read++) open += text[read] === '(' ? 1 : text[read] === ')' && open ? -1 : 0;
    return { word, start, end: start + word.length, open };
  });
  const before = (k: number) => text.slice(Math.max(0, words[k].start - 30), words[k].start);
  /**
   * The "b)" or "b." in front of a part of the question, but not the end of "(a + b)" or "x^2 + b." And the 2 of "Step 2 - x^2".
   */
  const isLabel = (k: number) => {
    const { word, open } = words[k];
    return (
      (!open && /^\(?(?:\p{L}|\d{1,2})\)$/u.test(word) && !(word[0] === '(' && /[-−–—+×÷*·⋅]\s$/.test(before(k)))) ||
      (/^(?:\p{L}|\d{1,2})\.$/u.test(word) && /[\p{L}\d)]\s*$/u.test(before(k))) ||
      (/^\d+$/.test(word) && LABEL.test(before(k)))
    );
  };
  const belongs = (k: number, near: number, signs = 0): boolean => {
    const word = words[k]?.word;
    const between = word && text.slice(Math.min(words[k].end, words[near].end), Math.max(words[k].start, words[near].start));
    if (!word || /[\uFFFC\t\n]|\s{2}/.test(between!) || isLabel(k)) return false; // "x² = 9     x² = 16" are two equations
    // A sign alone stands between two things: "= 6s^2" after "Surface area" starts with 6, and in "x^2 = 4 - see page 5" the dash
    // is no minus.
    if (/^[-−–—+=<>≤≥≠±×·⋅*÷/]$/.test(word))
      return (
        (signs < 2 && belongs(2 * k - near, k, signs + 1)) ||
        (k > near
          ? (word === '=' ? /^(?:\s*(?:\uFFFC|$)|\t|\n|\s{2})/ : /^\s*(?:\uFFFC|$)/).test(text.slice(words[k].end))
          : /\uFFFC\s*$/.test(before(k)))
      );
    return (
      mathy(word.replace(/[;:?!]+$/, '')) &&
      (!ENGLISH.test(word.replace(/^\(|\)$/g, '')) || /[=+\-−–—*×·⋅÷/<>]$/.test(words[near].word))
    );
  };
  const out: [number, number][] = [];
  let [at, done] = [0, -1]; // the word of this place, and the last word of the piece before
  for (const place of places.sort((a, b) => a - b)) {
    while (words[at]?.end <= place) at++;
    if (at <= done || !words[at]) continue;
    let first = at;
    let last = at;
    while (first - 1 > done && belongs(first - 1, first) && !/[.,;:?!]$/.test(words[first - 1].word)) first--;
    while (!/[.,;:?!]$/.test(words[last].word) && belongs(last + 1, last)) last++;
    done = last;
    let { start } = words[first];
    let end = words[last].end - (/(?<![.,;:?!])[.,;:?!]+$/.exec(words[last].word)?.[0].length ?? 0);
    // Quotes and brackets around the math are no part of it, as in "Volume (in cm³)", but those of "length × (4 + 3)" are.
    for (let was = ''; was !== text.slice(start, end) && !(start === place && /[([{]/.test(text[place]));) {
      was = text.slice(start, end);
      const [inside, left, right] = [was.slice(1, -1), was.slice(1), was.slice(0, -1)];
      const [opens, ends] = [/^[([{]/.test(was), /[)\]}]$/.test(was)];
      if (/^["“”]/.test(was) || (opens && (closes(left) || (ends && closes(inside))))) start++;
      if (/["“”]$/.test(was) || (ends && (closes(right) || (opens && closes(inside))))) end--;
    }
    // Nor is the half of a pair that a blank cuts in two: "5 × (10 + 3) = (5 × ____)" ends at the "=".
    const half = start + lone(text.slice(start, end));
    if (half > place && /[([{]/.test(text[half]) && /^\s?\uFFFC/.test(text.slice(end)))
      end = start + text.slice(start, half).trimEnd().length;
    out.push([start, end]);
  }
  return out;
}

/**
 * Signs that belong to the number or the letter beside them: "$5", "50%", "½", "a′" and the "3!" of "(3! + 2) × 4", which ends no
 * sentence.
 */
const BESIDE = /[¼-¾⅐-⅞%¢′]|[$£€](?=\s?[\d.])|(?<=\p{L})['’](?=\s?[)\]=+×÷*/−–-])|(?<=[\p{L}\d)])!(?=\s?[-−–—+=×÷*/)\]])/gu;

/** All math typed as plain text in a line, from left to right. */
export function typedMath(parts: Part[]): TypedMath[] {
  const text = flatText(parts);
  const signs = lostSigns(text);
  const places = [
    ...Array.from(text.matchAll(/(?:sqrt|√)\s?\(/g), (m) => m.index),
    ...signs.flatMap(({ from, words }) => (words.length ? [] : [from])),
    ...smallMath(parts),
  ];
  if (!places.length) return [];
  const line = parts
    .map((p) =>
      p.type !== 'text' ? '\uFFFC' : p.script ? p.text.replace(/\p{L}|[-−–—+]$/gu, (all) => '0'.repeat(all.length)) : p.text,
    )
    .join(''); // a raised letter makes no word with the letter before it, and the sign of an ion takes nothing after it
  const factorials = new Set(signs.flatMap(({ from, words: [says] }) => (says === 'factorial' ? [from] : [])));
  const math = line.replace(BESIDE, '0').replace(/!/g, (sign, k) => (factorials.has(k) ? '0' : sign));
  return pieces(text, math, places).map(([start, end]) => {
    const [endPart, endOffset] = placeOf(parts, end - 1);
    return { text: text.slice(start, end), start, end, from: placeOf(parts, start), to: [endPart, endOffset + 1] };
  });
}

/**
 * What counts as a number beside a dash, as a blank does: a lone "?", a shape or a small picture, the signs in "½", "x⁴", "90%",
 * "25¢", "f'(2)" and "5! -", the point in "3 in. - 2 in.", and words such as "tens" in "8 tens - 5 tens" and "squared" in "x
 * squared - 9 = 0".
 */
const NUMBERS =
  /[■-◿★☆⬤♡\p{Extended_Pictographic}\uFE0F¼-¾⅐-⅞⁰-ₜ%∞'’′″∠∆˚º℃℉$£€¢_]|(?<![^\s=+×÷*/(−–—\-])\?(?![^\s=+×÷*/)−–—\-])|!(?=\s?[-−–—+=×÷*/])|(?<=\d\s?(?:in|ft|yd|mi|lbs?|oz|pts?|qts?|gal|hrs?|min|sec|[ckm]?m|k?g|m?L))\.(?=\s?[-−–—+=×÷\d])|(?<=\d\s?)\p{Ll}{3,}|\b(?:squared|cubed|times|plus|factorial|prime)\b/gu;
const SPREAD = /(?<=\S)[ \u00A0\t]+(?=[-−–—+×÷*·=](?:\s|$))|(?<=(?:^|\s)[-−–—+×÷*·])[ \u00A0\t]+(?=\S)/g;
/** The dashes of a line that a voice passes over. */
function dashesIn(parts: Part[]): Lost[] {
  const line = flatText(parts);
  // The raised dash of "Cl⁻" and "SO₄²⁻" can only be the minus of an ion.
  const ions = parts.flatMap((p, k): Lost[] => {
    if (p.type !== 'text' || p.script !== 'sup' || !/^\s?\d*[-–—]\s*$/.test(p.text)) return [];
    const at = startOf(parts, k);
    const from = at + p.text.search(/[-–—]/);
    return /[\p{L}\d)\]]/u.test(line[at - 1] ?? '') ? [{ from, to: from + 1, words: ['minus'], minus: true }] : [];
  });
  // "8  –  3  =" is "8 – 3 =" spaced out: beside a sign that stands alone, any space counts as one.
  const gone = new Set<number>();
  for (const { 0: spaces, index } of line.matchAll(SPREAD)) for (let k = 1; k < spaces.length; k++) gone.add(index + k);
  const at = Array.from({ length: line.length }, (_, k) => k).filter((k) => !gone.has(k));
  const text = at
    .map((k) => line[k])
    .join('')
    .replace(SPREAD, ' ');
  const math = text
    .replaceAll('\uFFFC', '0')
    .replace(NUMBERS, (all) => '0'.repeat(all.length))
    .replaceAll('≈', '=')
    .replace(/["“”]/g, ' ');
  // The real minus signs count too, so the pieces stay the same when one dash after the other becomes one.
  const places = Array.from(math.matchAll(/\S+/g)).flatMap(({ 0: word, index }) =>
    /[-−–—]/.test(word) && mathy(word.replace(/[;:?!]+$/, '')) ? [index + word.search(/[-−–—]/)] : [],
  );
  if (!places.length) return ions;
  const said = new Set(
    parts.flatMap((p, k) => {
      const start = startOf(parts, k);
      return p.type === 'text' ? Array.from(p.text.matchAll(SAID), (m) => start + m.index) : [];
    }),
  );
  const lost = pieces(text, math, places)
    .flatMap(([start, end]) => lostDashes(text, start, end))
    .map((one) => ({ ...one, from: at[one.from], to: at[one.from] + 1 }));
  return [...ions, ...lost.filter(({ from }) => !said.has(from) && !ions.some((ion) => ion.from === from))];
}

/**
 * The words around a part that are reworded together, as [first, one past the last]. A bold or coloured word belongs to its
 * sentence.
 */
export function wordsAround(parts: Part[], at: number): [from: number, to: number] {
  const plain = (part?: Part) => part?.type === 'text' && !part.script && !part.href;
  let [from, to] = [at, at + 1];
  if (plain(parts[at])) {
    while (plain(parts[from - 1])) from--;
    while (plain(parts[to])) to++;
  }
  return [from, to];
}

/** The colons that are lost. Math that is typed counts as the equation it becomes, so the same ones are lost before and after. */
function colonsIn(parts: Part[], about?: About): Lost[] {
  if (!parts.some((p) => p.type === 'text' && p.text.includes(':'))) return [];
  const line = parts.map((p) => (p.type === 'text' ? p.text : p.type === 'blank' ? '\uFFFC' : EQUATION)).join('');
  let [text, at] = ['', 0];
  for (const { start, end } of typedMath(parts)) ((text += line.slice(at, start) + EQUATION.repeat(end - start)), (at = end));
  return lostColons(text + line.slice(at), about);
}

/**
 * The signs of a line that are lost on somebody who listens. Brackets with raised letters or a link between them are left out,
 * because no words can take their place.
 */
export function lostIn(parts: Part[], about?: About): Lost[] {
  const text = flatText(parts);
  const words = lostSigns(text, about);
  const signs = [
    ...words,
    ...colonsIn(parts, about).filter(({ from }) => !words.some((one) => from >= one.from && from < one.to)),
  ].filter(({ from, to, words }) => !words.length || placeOf(parts, to - 1)[0] < wordsAround(parts, placeOf(parts, from)[0])[1]);
  if (!/[-–—]/.test(text)) return signs.sort((a, b) => a.from - b.from);
  // In math with raised letters the dash still goes to the voice, which may pause there. The equation brings the minus.
  const covered = new Uint8Array(text.length);
  for (const { from, to } of signs) covered.fill(1, from, to);
  for (const { start, end } of typedMath(parts))
    if (!signs.some(({ from }) => /[([{]/.test(text[from]) && from >= start && from < end)) covered.fill(1, start, end);
  return [...signs, ...dashesIn(parts).filter(({ from }) => !covered[from])].sort((a, b) => a.from - b.from);
}

/** Every text block inside a block, with the path to it. */
export function* textBlocks(
  blocks: Block[],
  path: number[] = [],
): Generator<{ block: Exclude<Block, { kind: 'table' }>; path: number[] }> {
  for (const [i, block] of blocks.entries()) {
    if (block.kind !== 'table') yield { block, path: [...path, i] };
    else
      for (const [r, row] of block.rows.entries())
        for (const [c, cell] of row.entries()) yield* textBlocks(cell, [...path, i, r, c]);
  }
}
