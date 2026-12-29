// Which question every answer box belongs to, as a short mark made of that question's words. The student page keeps an
// answer under the mark of its box, so in a corrected worksheet it comes back to the same question, or to none.
import { type Box, type Boxes, written } from './boxes.ts';
import {
  asks,
  FORM_LINE,
  headsOf,
  HOUSEKEEPING,
  isFrame,
  isOption,
  isRoom,
  label,
  POINTS_BACK,
  sectionTitle,
  typedLabel,
} from './questions.ts';
import { clip, flatText } from './text.ts';
import type { Block, Part } from './types.ts';

/** One line of the worksheet, or one row of a table. */
interface Line {
  /** What stands there, with "_" for every box. */
  words: string;
  boxes: Box[];
  /** For the row of a table: in which cell each box is. */
  cells?: string[];
  /** How many lines of the worksheet come before it. */
  above: number;
  /** Nothing but a place to write: "5. ____" */
  room?: boolean;
  /** How it is numbered: "1", "A" or "a". */
  sort?: string;
}

/** It goes from its number to the next one. A line without a number stays with the question above, because it may be about it. */
interface Question {
  number: number;
  /** Its first words, for people. */
  asks: string;
  /** The title of the worksheet, and then the headings over it, each at its level: "Chapter 2", "Vocabulary". */
  titles: string[];
  /** What stands above the numbers and goes for all of them: an instruction, a text to read, a picture. */
  lead: string[];
  lines: Line[];
  before?: Question;
  /**
   * "Name: ____ Date: ____", which many worksheets have in common. The page asks for more than that before it takes two for the
   * same.
   */
  form?: true;
}

const NUMBERED = /^(?:question|problem|q)\.?\s*(\d+)\s*/i;
const BONUS = /^(?:bonus|extra credit|challenge)\b/i;
/**
 * What the teacher calls the question that starts at this line: "3", "A" or "a", and "0" for a bonus. Nothing for a choice, or
 * for room to write in.
 */
export function numberOf(blocks: Block[], i: number): string {
  const b = blocks[i];
  if (b.kind === 'table' || isOption(blocks, i) || isRoom(b)) return '';
  const text = flatText(b.parts).trim();
  return label(b) || (NUMBERED.exec(text)?.[1] ?? '') || (BONUS.test(text) ? '0' : '');
}
/** "Due Monday." may change, and every question stays what it is. */
const isChore = (text: string) =>
  text.split(/(?<=[.!])\s+/).every((sentence) => HOUSEKEEPING.test(sentence) || /^due\b/i.test(sentence));

/** Short, the same for the same words, and different for any others. After cyrb53 by bryc, which is in the public domain. */
export function fingerprint(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return [a ^ (b >>> 15), b ^ (a >>> 13)].map((n) => (n >>> 0).toString(36)).join('-');
}

/** Another picture makes another question. A better description of the same picture does not. */
const inFile = (p: Part) =>
  p.type === 'text'
    ? p.text
    : p.type === 'blank'
      ? '_'
      : p.type === 'math'
        ? p.mathml
        : p.decorative
          ? ''
          : fingerprint(p.src ?? p.name + p.alt);
/** The number changes when a question above is taken out. */
const withoutNumber = (text: string) => text.slice((typedLabel(text) ?? NUMBERED.exec(text))?.[0].length ?? 0).trim();
const withoutBoxes = (lines: Line[]) => lines.map((line) => ({ ...line, boxes: [] }));

/** For every box its mark, and the first words of its question. */
export function marksOf(blocks: Block[], boxes: Boxes): Map<Box, { mark: string; asks: string }> {
  const boxesOfCell = (cell: Block[]): Box[] => boxes.get(cell) ?? cell.flatMap(boxesIn);
  const boxesIn = (b: Block): Box[] =>
    b.kind === 'table' ? b.rows.flat().flatMap(boxesOfCell) : [...b.parts, b].flatMap((key) => boxes.get(key) ?? []);
  const wordsOf = (b: Block): string =>
    b.kind === 'table'
      ? b.rows.map(rowWords).join('\n')
      : withoutNumber(b.parts.map(inFile).join('').replace(/\s+/g, ' ').trim()) + (b.answer ? ' _' : '');
  const rowWords = (row: Block[][]): string => row.map((cell) => (cell.length ? cell.map(wordsOf).join(' ') : '_')).join(' | '); // an empty cell counts the same without its box, so "No boxes here" moves no answer

  // 1. Cut the worksheet into questions.
  const page: string[] = [];
  const questions: Question[] = [];
  /** The worksheet's own title. Where no line has its style, the first one that looks like a title is taken for it. */
  const titled = blocks.find((b) => b.kind !== 'table' && (b.title || (b.kind === 'heading' && b.level <= 1)));
  let titles: string[] = [];
  let lead: string[] = [];
  let since: Line[] = []; // the lines since the last box, which the next question is read after
  const lineOf = (words: string, boxes: Box[], more: Partial<Line> = {}): Line => ({
    words,
    boxes,
    above: page.push(words) - 1,
    ...more,
  });

  /** `within`: the question that has these lines in a cell of its table. */
  function visit(blocks: Block[], within?: Question, sort?: string): void {
    const siblings = blocks.flatMap((b) => (b.kind === 'table' && isFrame(b) && b.rows[0][0].length ? b.rows[0][0] : [b]));
    let question: Question = { ...(within ?? { number: NaN, asks: '', titles, lead }), lines: withoutBoxes(within?.lines ?? []) };
    questions.push(question);
    const begin = (number = NaN, asks = '') =>
      questions.push((question = { number, asks, titles, lead, lines: [], before: question }));

    for (const [i, b] of siblings.entries()) {
      if (b.kind === 'table') {
        table(b, question, sort);
        continue;
      }
      const text = flatText(b.parts).trim();
      const [option, room] = [isOption(siblings, i), isRoom(b)];
      const number = numberOf(siblings, i);
      const own = number && (/\d/.test(number) ? '1' : /[A-Z]/.test(number) ? 'A' : 'a');
      const line = lineOf(wordsOf(b), boxesIn(b), { room, sort: own });

      if (own && (own === '1' ? /^\d+$/.test(number) || parseInt(number) !== question.number : !sort || sort === own)) {
        // "a)" under "3." is a part of it, and so is "3a". Right under a heading "A." is a question itself.
        const over = since.filter((line) => line.sort !== own);
        if (over.length) lead = over.map(({ words }) => words);
        [since, sort] = [[], own];
        begin(parseInt(number), clip(withoutNumber(written(b.parts)).replace(/(?<=[.?!:])(?: blank)+$/, ''), 12));
      } else if (
        !own &&
        !line.boxes.length &&
        (b.kind === 'heading' || ((sectionTitle(b) || b.title || !line.above) && !/[.?!:]["”’)\]]*$/.test(text)))
      ) {
        if (!isChore(text)) {
          const isOwn = titled ? b === titled : !titles.length && b.kind !== 'heading';
          // A line that only looks like a heading takes the place of the last one, but not of a "Chapter 2" on level 1, which it
          // stands under.
          const level = isOwn ? 0 : b.kind === 'heading' ? b.level : Math.max(titles.length - 1, 2);
          titles = titles.slice(0, level);
          titles[level] = line.words;
        }
        [lead, since, sort] = [[], [], undefined];
        begin();
        continue;
      } else if (line.boxes.length && FORM_LINE.test(text) && Number.isNaN(question.number)) {
        questions.push({ number: NaN, asks: '', titles: [], lead: [], lines: [line], form: true });
        continue;
      }
      question.lines.push(line);
      if (line.boxes.length) since = [];
      else if (!option && !isChore(text)) since.push(line);
    }
  }

  function table(t: Extract<Block, { kind: 'table' }>, question: Question, sort?: string): void {
    const outside = [titles, lead, since] as const;
    const heads = headsOf(t);
    for (const [r, row] of t.rows.entries()) {
      const head =
        heads[r] === undefined || heads[r] === r ? [] : [{ words: rowWords(t.rows[heads[r]]), boxes: [], above: page.length }];
      // "1. What is iron? ____" in a cell is a question itself. In "Iron | ____" the row says what goes into the box.
      const asking = row.filter(
        (cell) => boxesOfCell(cell).length && cell.some((b) => b.kind !== 'table' && label(b) && !isRoom(b)),
      );
      const here = row.map((cell) => (asking.includes(cell) ? [] : boxesOfCell(cell)));
      const line = lineOf(rowWords(row), here.flat(), {
        room: row.flat().every(isRoom),
        cells: here.flatMap((boxes, c) => boxes.map((_, k) => `${c}.${k}`)),
      });
      questions.push({ ...question, lines: [...withoutBoxes(question.lines), ...head, line] });
      for (const cell of asking) {
        since = [...outside[2], ...head];
        visit(cell, question, sort);
        [titles, lead] = outside;
      }
    }
    const whole = lineOf(wordsOf(t), []);
    question.lines.push(whole);
    since = boxesIn(t).length ? [] : [...outside[2], whole];
  }
  visit(blocks);

  // 2. The words that decide for every box.
  const found = questions.flatMap(({ number, asks: first, titles: [title, ...sections], lead, lines, before, form }) => {
    const all = lines.map(({ words }) => words);
    const text = all.join(' ').replaceAll('_', ' ').trim();
    const isShort = text.split(/\s+/).length < 8;
    // A corrected title changes no question, unless it says what to do: "Write the opposite" over "1. hot ____".
    const above = [
      ...(sections.length || asks(text) || FORM_LINE.test(text) ? sections : [title]),
      ...lead,
      ...(before && isShort && POINTS_BACK.test(text) ? before.lines.map(({ words }) => words) : []),
    ];
    return lines.flatMap(({ boxes, room, ...line }, i) => {
      // What comes after the box counts too, up to the next one: it may be what there is to choose from.
      const next = lines.findIndex((line, k) => k > i && line.boxes.length);
      const words = [...above, ...all.with(i, `> ${all[i]}`).slice(0, next < 0 ? undefined : next)].filter(Boolean).join('\n'); // ">" is the line that the box is in
      return boxes.map((box, k) => {
        const named = /^(?:Question|Answer to) \(?(\d+)/.exec(box.name)?.[1];
        const elsewhere = !!room && !!named && Number(named) !== number; // "5. ____" on a list of answers
        return { box, asks: first, words: `${words}\n${line.cells?.[k] ?? k}`, above: line.above, elsewhere, form };
      });
    });
  });

  // 3. A question that is on the page twice is told apart by everything above it.
  const same = Map.groupBy(found, ({ words }) => words);
  return new Map(
    found.map(({ box, asks, words, above, elsewhere, form }) => {
      const all = elsewhere || same.get(words)!.length > 1 ? ['twice', ...page.slice(0, above), words].join('\n') : words;
      return [box, { mark: box.who ? 'name' : `${form ? 'form-' : ''}${fingerprint(all)}`, asks }];
    }),
  );
}
