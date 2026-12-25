// Finds what may be a gap to fill in and may be nothing at all: "c_t", "3x_", "Water boils at          degrees". The teacher is
// asked, once for each line.
import { OPEN } from './questions.ts';
import { flatText, placeOf, startOf, TICKS, type TypedMath, wordsAround } from './text.ts';
import type { TextBlock } from './types.ts';

/** "Write the missing letters.", "Spelling". Not "Count the vowels in my_word." */
const ABOUT_WORDS =
  /\b(?:missing\s+(?:letter|vowel|consonant)|(?:write|add|fill\s+in)\s+the\s+(?:\w+\s+)?vowel|complete\s+(?:the|each)\s+words?\b(?!\s+prob)|spell)/i;

/** Where a gap stands in a line, and how it looks once it is a blank for sure. */
interface Gap {
  start: number;
  end: number;
  blank: string;
}

/** Whether a "_" is part of a name: a_b.docx, me_2@school.edu, sort_by(x), __init__, x_1, or one of the names of the sheet. */
function inName(text: string, { start, end }: Gap, names: Set<string>): boolean {
  const [before, gap, after] = [
    text
      .slice(Math.max(0, start - 60), start)
      .split(/[\s\uFFFC]/)
      .at(-1)!,
    text.slice(start, end),
    text.slice(end, end + 60).split(/[\s\uFFFC]/)[0],
  ];
  if (/[@\\]|:\/\/|www\.|\p{L}[\p{L}\d_-]+\.\p{L}|\p{L}\(|\p{L}_[({]/iu.test(before + gap + after)) return true;
  const word = before.split(/[^\p{L}\d_]/u).at(-1)! + gap + after.split(/[^\p{L}\d_]/u)[0];
  return /^__\p{L}{3,}__$|\p{L}_\d/u.test(word) || names.has(word);
}

/** "c_t", "b__k" and "c_ _t". "Tom is ( ) than me.", but not "f( )". */
function typedGaps(text: string, names: Set<string>): Gap[] {
  const isChoice = TICKS.test(text); // "( ) apples ( ) pears"
  return Array.from(
    text.matchAll(
      /_+(?:[ \u00a0]_+)*|(?<!\p{L})\([ \u00a0]\)|(?<=(?:[=+−–×÷·*-]|^(?:\(?\d{1,3}[.)])?)\s*)\?(?=\s*[=+−–×÷·*<>-])/gu,
    ),
    ({ 0: gap, index }) => ({
      start: index,
      end: index + gap.length,
      blank: gap[0] === '(' ? '(   )' : gap === '?' ? '____' : gap.replace(/[ \u00a0]/g, '').repeat(3),
    }),
  ).filter((gap) => text[gap.start] === '?' || (text[gap.start] === '(' ? !isChoice : !inName(text, gap, names)));
}

/**
 * The words of a sheet in which a "_" is part of a name, in every line: "F_net" when one line says "F_net = ma", and
 * "first_name". A sheet about words has none, not even in "c_t = cat".
 */
export function namesIn(lines: string[]): Set<string> {
  if (lines.some((line) => ABOUT_WORDS.test(line))) return new Set();
  const wordsOf = (some: string[]) =>
    some.flatMap((line) => line.match(/(?<![\p{L}\d_])\p{L}[\p{L}\d]*(?:_[\p{L}\d]+)+(?![\p{L}\d_])/gu) ?? []);
  const inMath = wordsOf(lines.filter((line) => /[=+<>≤≥≈≠×÷]/.test(line)));
  // "first_name" has a word on both sides, and a word has a vowel. But one "c_t" on the sheet, or a blank that was one, and all
  // of these are words with a gap.
  // shortcut: "or_nge" has a vowel on both sides too, so where nothing on the sheet tells it is taken for a name. A list of words
  // would know more.
  const all = new Set([
    ...inMath,
    ...wordsOf(lines).filter((word) => word.split('_').every((piece) => /^(?=.*[aeiouy])..+$/i.test(piece))),
  ]);
  const inWord = (line: string, { start, end }: Gap) =>
    /^\p{L}\p{L}$/u.test(line.slice(start - 1, start) + line.slice(end, end + 1));
  return lines.some((line) => /\p{L}\uFFFC\p{L}/u.test(line) || typedGaps(line, all).some((gap) => inWord(line, gap)))
    ? new Set(inMath)
    : all;
}

// Tabs, five spaces or more, or fewer between two signs or commas, or a single "…" or "...". The end of the line is one too when
// the sentence has another: "length =          width ="
const WIDE =
  /[ \u00a0]*\t[ \u00a0\t]*|[ \u00a0]{5,}|(?<=[=+−–×÷·*-])[ \u00a0]{2,4}(?=[=+−–×÷·*<>-])|(?<=\d\s?x)[ \u00a0]{2,4}(?==)|(?<=,)[ \u00a0]{1,4}(?=,)|[ \u00a0]*(?<![.…])(?:…(?!…|\.\.)|\.{3,5}(?![.…]))[ \u00a0]*|(?<![ \u00a0]{5}|\t|[.…][ \u00a0]*)$/g;
const WHO = /\b(?:I|you|he|she|it|we|they|there|this|these|who)$/i;
// What comes after a gap in a sentence: a small letter that is no "a." and no "x =", or the sign that ends it. Or a hint, "(go)".
const GOES_ON = /^(?!(?:\p{L}|[ivx]{2,4})[.)]\s|\p{L}{1,2}\s*=)[\p{Ll}.,;?!°%]/u;
const HINT = /^\(\p{Ll}/u;

/**
 * The wide gaps inside a sentence or a sum: "Water boils at          degrees", "He … (go) to school.", "5 +          = 12". Not
 * those that
 * lay out the page, between labels, choices or columns: "nucleus          membrane", "a) 3          b) 4", "Quiz 3          Name:
 * ____".
 */
function wideGaps(text: string): Gap[] {
  const ends = /[.?!]["”’)]*\s*$/.test(text.slice(-20));
  let [from, at] = [0, 0]; // where the sentence starts, and where the gap before this one ends
  const all = Array.from(text.matchAll(WIDE), ({ 0: gap, index: start }) => {
    const last = Array.from(text.slice(at, start).matchAll(/[.?!:](?=\s|$)|\n|^\s*\(?\p{L}\)/gu)).at(-1);
    if (last) from = at + last.index + last[0].length;
    const said = text.slice(Math.max(from, start - 40), start).trim();
    const twoWords = text
      .slice(Math.max(from, at, start - 40), start)
      .trim()
      .includes(' ');
    const first = /[\p{L}\d\uFFFC]/u.exec(text.slice(from, start))?.[0] ?? '';
    at = start + gap.length;
    const after = text.slice(at, at + 20);

    const [isDots, isTab] = [/[.…]/.test(gap), gap.includes('\t')];
    const [goesOn, hint] = [GOES_ON.test(after), HINT.test(after) && (ends || isDots)];
    const isOpen = OPEN.test(said) || WHO.test(said); // "Water boils at" and "He" need more words, "My sister went" may be all
    const isSentence = /[\p{Lu}\d]/u.test(first) || (isOpen && first === '\uFFFC'); // "____ is          than me.", but not "____ petal          makes pollen."
    const inColumns = isTab && !(ends && said.length > 1); // "I am     yo soy" and "A     the heart pumps blood." with a tab in them
    const inSentence =
      isSentence &&
      (hint ||
        (isOpen
          ? !inColumns && (goesOn || ((ends || isDots) && /^(?:\p{Lu}|$)/u.test(after))) // "Water boils at          degrees", "The          War began in 1861."
          : goesOn && ends && twoWords && !isDots && !isTab)); // "My sister went          the store.", but not "Wait … what"
    const atStart = !said && ends && !isTab && /^(?:is|are|was|were|has|have|had|can|will) \S/.test(after); // "          is the largest planet."
    const inSum =
      /(?:[\p{L}\d)\uFFFC]\s*[=+−–×÷·*-]|[\d)\uFFFC]\s*x)$/u.test(said) &&
      (/^[=+−–×÷·*<>-]/.test(after) || (said.endsWith('=') && goesOn)) &&
      !(isDots && /\+.*\+/.test(said)); // not "1 + 2 + … = 10"
    const inRow = !isDots && said.endsWith(',') && after[0] === ','; // "3, 6,     , 12", but not "1, 2, …, 10"
    const isFirst = /^(?:\(?\d{1,3}[.)])?$/.test(said) && !isTab && /^(?:[+−–×÷·*-]|x(?=\s))\s?\d[^=]*=/.test(after); // "4) ..... + 5 = 12"
    const isGap = !(isDots && /\d\.\d+$/.test(said)) && (inSentence || atStart || inSum || inRow || isFirst); // "Is 0.333... (a third) more?"
    if (isTab && !isGap) from = at; // the next column
    // About as wide on paper as before.
    const blank = ` ${'_'.repeat(Math.max(4, isDots ? 0 : (gap.length * (isTab ? 8 : 1)) >> 1))}${/^[.,;?!°%]|^$/.test(after) ? '' : ' '}`;
    return { start, end: at, blank, from, isGap, maybe: goesOn || hint || (!after && isOpen) };
  });
  const sentences = new Set(all.flatMap(({ isGap, from }) => (isGap ? [from] : [])));
  return all.filter(({ isGap, maybe, from }) => isGap || (maybe && sentences.has(from)));
}

/**
 * All gaps of a line as one question: the first of them, the words they stand in, and the same line with a blank for each, piece
 * by piece.
 */
export function gapsIn(
  { parts, answer }: TextBlock,
  names = new Set<string>(),
  math: TypedMath[] = [],
): { part: number; at: number; found: string; blanks: [part: number, text: string][] } | undefined {
  const text = flatText(parts);
  const gaps = [...typedGaps(text, names), ...wideGaps(text)]
    .filter(({ start, end }) => !math.some((one) => start >= one.start && end <= one.end)) // typed math is a question of its own
    .sort((a, b) => a.start - b.start);
  if (!gaps.length || (answer && gaps.length === 1 && text[gaps[0].start] !== '_' && !/[^\s.]/.test(text.slice(gaps[0].end))))
    return; // the box after "1. The sun is a star. ( )" is the place for it
  const partAt = (start: number) => placeOf(parts, Math.min(start, text.length - 1))[0]; // the last one may stand after the last word
  const blanks = Array.from(
    Map.groupBy(gaps, ({ start }) => wordsAround(parts, partAt(start))[0]),
    ([part, here]): [number, string] => {
      const [from, to] = wordsAround(parts, part).map((k) => startOf(parts, k));
      return [
        part,
        here.map(({ start, blank }, k) => text.slice(k ? here[k - 1].end : from, start) + blank).join('') +
          text.slice(here.at(-1)!.end, to),
      ];
    },
  );
  const [{ start, end }] = gaps;
  /** From the first gap to this end, with the word before and after. A "_" that touches no space is in a word already. */
  const words = (end: number) =>
    (text[start] === '_' ? /[^\s\uFFFC]*$/ : /[^\s\uFFFC]*\s*$/)
      .exec(text.slice(Math.max(0, start - 60), start))![0]
      .trimStart() +
    text.slice(start, end) +
    (text[end - 1] === '_' ? /^[^\s\uFFFC]*/ : /^\s*[^\s\uFFFC]*/).exec(text.slice(end, end + 60))![0].trimEnd();
  const all = words(gaps.at(-1)!.end);
  return { part: partAt(start), at: start, found: all.includes('\uFFFC') ? words(end) : all, blanks };
}
