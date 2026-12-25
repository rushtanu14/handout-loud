// Words that only the space between them keeps apart: a word bank in one row, or two columns to match. Read aloud, they run into
// each other.
import { FORM_WORDS, isPair, OPEN } from './questions.ts';
import { flatText, placeOf, startOf, wordsAround } from './text.ts';
import type { Block, TextBlock } from './types.ts';

const WIDE = '(?<![ \\u00a0\\t])(?:[ \\u00a0]*\\t[ \\u00a0\\t]*|[ \\u00a0]{3,})';
/** "Word bank: " or "4. Circle the noun: ", before the first of the words. */
const FRONT = /^\s*(?:\(?(?:\d{1,3}|\p{L})[.)]\s+)?(?:[^:]{1,60}:\s*)?/u;

/** "She was very   very   tired" is a sentence. */
const IN_SENTENCE = /\b(?:I|you|he|she|it|we|they|is|are|was|were|has|have|had|do|does|did|can|will)\b/i;

/** "inertia   net force   velocity" with commas, and as it stands there. Not a form, and no sentence with gaps in it. */
function withCommas(line: string): { line: string; found: string } | undefined {
  const [front] = FRONT.exec(line)!;
  const row = line.slice(front.length).trimEnd();
  const words = row.split(new RegExp(WIDE));
  const isWord = (one: string) =>
    one.length <= 40 &&
    /\p{L}{2}/u.test(one) &&
    !/[.,;:?!=\uFFFC]|^\(?[\p{L}\d]{1,3}\)/u.test(one) &&
    !OPEN.test(one) &&
    !IN_SENTENCE.test(one);
  if (words.length < 3 || !words.every(isWord)) return;
  return { line: front + words.join(', '), found: row };
}

/** The words of a line in a row, with commas between them. */
export function inRow({ kind, title, parts, ...b }: TextBlock): { line: string; found: string } | undefined {
  const text = flatText(parts);
  // shortcut: a row with a raised or lowered letter in it, such as m² typed as two pieces, is left as it is. To mend it, every
  // piece needs new words of its own.
  if (
    kind === 'heading' ||
    title ||
    wordsAround(parts, 0)[1] !== parts.length ||
    FORM_WORDS.test(text) ||
    isPair({ ...b, kind, title, parts })
  )
    return;
  const rows = text.split('\n').map((line) => withCommas(line) ?? { line, found: '' });
  const found = rows.find(({ found }) => found)?.found;
  return found ? { line: rows.map(({ line }) => line).join('\n'), found } : undefined;
}

/**
 * Cuts a line at the wide gap before this letter: "13. newton   A. unit of mass". `whole`: both sides are nothing but words from
 * there on, so they can be moved.
 */
function cutAt(b: Block | undefined, letter: string) {
  if (!b || b.kind === 'table' || b.kind === 'heading') return;
  const text = flatText(b.parts);
  const gap = Array.from(text.matchAll(new RegExp(`${WIDE}(?=\\(?${letter}[.)]\\s*\\S)`, 'gi'))).at(-1);
  const [left, right] = gap ? [text.slice(0, gap.index), text.slice(gap.index + gap[0].length).trimEnd()] : ['', ''];
  if (
    !/\d|\p{L}{2}/u.test(left) ||
    /^[^\p{L}\d]*\p{L}[.)]\s/u.test(left) ||
    new RegExp(`${WIDE}\\(?[\\p{L}\\d]{1,2}[.)]\\s`, 'u').test(right)
  )
    return; // "a. cat   b. dog" are choices in a row
  const [part, to] = wordsAround(b.parts, placeOf(b.parts, gap!.index)[0]);
  return {
    part,
    left,
    right,
    found: `${left.split(/\s/).at(-1)}${gap![0]}${/^\S+/.exec(right)![0]}`,
    text: text.slice(startOf(b.parts, part), gap!.index),
    whole: to === b.parts.length,
  };
}

/**
 * Two columns to match from line `i` on, "13. newton   A. unit of mass" over "14. kilogram   B. unit of force", which are read
 * straight across.
 * `count` is how many lines that are, and `lines` the new words for each of them: the left side, and under the last one
 * everything from the right. Missing where an equation or a picture is in the way.
 */
export function columnsAt(
  blocks: Block[],
  i: number,
): { found: string; count: number; lines?: [part: number, text: string][] } | undefined {
  const cuts: NonNullable<ReturnType<typeof cutAt>>[] = [];
  for (let cut; cuts.length < 26 && (cut = cutAt(blocks[i + cuts.length], String.fromCharCode(97 + cuts.length)));)
    cuts.push(cut);
  if (cuts.length < 2) return;
  const under = cuts.map(({ right }) => `\n${right}`).join('');
  return {
    found: cuts[0].found,
    count: cuts.length,
    ...(cuts.every(({ whole }) => whole) && {
      lines: cuts.map(({ part, text }, k): [number, string] => [part, k < cuts.length - 1 ? text : text + under]),
    }),
  };
}
