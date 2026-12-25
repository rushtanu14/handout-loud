// Every answer box on the student page, and the name it is heard by. The page writes the boxes and the preview says them, so the
// two cannot differ.
import { keyLines, ownWords, sayMath } from './listen.ts';
import {
  ANSWER,
  asks,
  BULLET,
  columnOf,
  even,
  FORM_LINE,
  goesOnWith,
  hasBlank,
  headsOf,
  HOUSEKEEPING,
  isApart,
  isEmptyCell,
  isFrame,
  isLine,
  isLines,
  isOption,
  isPair,
  isNumberOnly,
  isRoom,
  isSign,
  isSum,
  label,
  lettered,
  MATH_BLANK,
  namedBy,
  numberBlanks,
  OPEN,
  picturesLast,
  placesFirst,
  questionFor,
  questionsIn,
  startsNew,
  typedLabel,
  withoutMatches,
  withoutPair,
  withoutPoints,
} from './questions.ts';
import { MOST_ROWS } from './student.ts';
import { clip, flatText, ONLY_TICKS, textBlocks, withoutTicks } from './text.ts';
import type { Block, Part, TableBlock, TextBlock } from './types.ts';

export interface Box {
  name: string;
  /** Lines to write on. 0 is a gap inside a sentence. */
  rows: number;
  /** The student writes their own name here. */
  who?: true;
}
/**
 * Looked up by what the box stands for: a blank, an equation with blanks in it, an empty table cell, or the block with answer
 * space after it.
 */
export type Boxes = Map<object, Box[]>;

/**
 * The name of a box, given which one of its question it is: "2 of 3", or nothing when there is only one. `mark`: the number the
 * teacher gave its line.
 */
interface Name {
  of: object;
  mark?: number;
  say: (which: string) => string;
}

const IS_NAME = /^(?:(?:your|student|student['’]s|pupil|full|first|print|my)\s+)*name$/i;
const SAYS = /[\p{L}\p{N}]/u;
const WHOLE = /[.?!]["”’)\]]*$/; // a sentence or a question that is over
/** "Put these in ABC order", "from least to greatest", but not "in order to" or "the order of operations". */
const IN_ORDER =
  /\b(?:sort|arrange|rank)\b(?! of\b)|\balphabeti|\border\b(?! (?:to|of operations)\b)|\b(?:least|\p{L}+est) to (?:the )?(?:least|\p{L}+est)\b/iu;
const UNIT = /^[^\s(]+(?<![.?!])$/; // "cm" after a blank

/**
 * The words a picture lends to a name. A long description lends none, so that picture goes by its number, as before somebody
 * described it.
 */
const called = (alt: string) => (ownWords(alt).split(/\s+/).length > 6 ? '' : ownWords(alt));
/**
 * The words as written, for names: the screen reader turns signs into speech itself. Only math needs putting into words. A wide
 * gap is one tab, but not the one after a number: "1)    5 + 3".
 */
export const written = (parts: Part[]) =>
  parts
    .map((p) =>
      p.type === 'text'
        ? even(p.text)
        : p.type === 'math'
          ? ` ${sayMath(p.mathml)} `
          : p.type === 'image'
            ? ` ${called(p.alt)} `
            : ' blank ',
    )
    .join('')
    .replace(/\s+/g, (gap) => (gap.includes('\t') ? '\t' : ' '))
    .trim()
    .replace(BULLET, '')
    .replace(/(?<=^|\t)([^\t]+)\t(?=([^\t]+))/g, (gap, one, next) =>
      typedLabel(one)?.[0] === one && !typedLabel(next) ? `${one} ` : gap,
    );
const wordsOf = (blocks: Block[]) =>
  blocks
    .map((b) => (b.kind === 'table' ? '' : written(b.parts)))
    .join(' ')
    .trim();
const withList = (b: TextBlock): Part[] =>
  b.list && b.list.format !== 'bullet' ? [{ type: 'text', text: `${b.list.text} ` }, ...b.parts] : b.parts;
const withNumber = (b: TextBlock) => written(withList(b));
/**
 * What is asked, without its points and what there is to choose from: "T   F", "□ Yes □ No", "A. 5   B. 8" or the "a. leaving a
 * union" that stands across from it.
 */
function asked(text: string): string {
  const all = withoutTicks(withoutPair(text));
  const sign = typedLabel(all)?.[0] ?? '';
  const across = /[a-z]\W*$/i.test(sign) ? /$^/ : /(?<![.?!:])\t\(?[a-z][.)]\)?\s.*$/i; // not in "a) 3x     b) 5x", which has one box
  const question = withoutPoints(
    withoutPair(all.slice(sign.length))
      .replace(/(?<=\S)\s+\(?(?:a[.)]\)?\s.{1,80}?\s\(?b|1\)\s.{1,80}?\s\(?2)[.)]\)?\s.*$/i, '')
      .replace(across, ''),
  ).replace(/,$/, '');
  return clip(SAYS.test(question) ? `${sign.trim()} ${question}`.trim() : text, 12);
}
const short = (text: string) => clip(text, 6).replace(/(?<![.:,;])[.:,;]$/, '');
/** The last words before a blank, from the sentence it stands in. */
const ending = (text: string) =>
  withoutPair(
    withoutPoints(text.slice(-300))
      .trim()
      .replace(/^.*(?<!\.\.)[.?!]["”’)\]]*\s+(?=\S)/, ''),
  )
    .split(/\s+/)
    .slice(-6)
    .join(' ')
    .replace(/^[,.;:)]+ |[:,.]$/g, '');
/** "Speed", but not "The speed is" or "Explain why". */
const isLabel = (text: string) =>
  /^\p{Lu}$/u.test(text) || (/\p{L}{2}/u.test(text) && text.split(/\s+/).length < 5 && !WHOLE.test(text) && !OPEN.test(text));

/** The highest number of the lines "1. ____" right under block `i`, also when a table sets them out. */
function lastNumber(blocks: Block[], i: number): number {
  let last = 0;
  for (const b of blocks.slice(i + 1)) {
    if (!isLine(b) && !isLines(b)) break;
    for (const line of b.kind === 'table' ? b.rows.flat(2) : [b]) last = Math.max(last, Number(label(line as TextBlock)) || 0);
  }
  return last;
}

const isShown = ({ kind }: TextBlock) => kind === 'equation' || kind === 'picture';
const speaks = (p: Part) => (p.type === 'text' ? SAYS.test(p.text) : p.type !== 'blank');

export function boxesOf(blocks: Block[]): Boxes {
  const answers = keyLines(blocks);
  const found: { key: object; name: Name; rows: number; who: boolean; place: string }[] = [];
  const nowhere = () => ({ number: '', main: '', letter: '', to: '' });
  /**
   * What a teacher calls the question at hand: "3", or "3b" for one of its parts. Letters start again under every number. `to`:
   * the last letter in the line.
   */
  let at = nowhere();
  /**
   * The last line that says something, or the last picture that is a question itself, with its number when it has one of its own.
   * `below`: a picture that has its place over it.
   */
  let above: { line: TextBlock; number: string; below?: true } | undefined;
  /** The task is to put something in order, so the words above a place are not the ones that go in it. */
  let inOrder = false;
  let title = '';
  /**
   * Inside a table: where, what a box without words of its own is called there, and the number when that has a cell of its own.
   */
  let cell: { place: string; name: string; sign: string } | undefined;
  let tables = 0;
  let named = false;
  const pictures = new Map(
    Array.from(textBlocks(blocks))
      .flatMap(({ block }) => block.parts)
      .filter((p) => p.type === 'image' && !p.decorative)
      .map((p, i) => [p, i + 1]),
  );
  /** The words of a line, cut at its wide gaps. A picture with no words in it or next to it is "picture 2". */
  function pieces(parts: Part[]): string[] {
    const counted = parts.map((p): Part =>
      pictures.has(p) && !written([p]) ? { type: 'text', text: ` \uFFFC${pictures.get(p)} ` } : p,
    );
    return written(counted)
      .split('\t')
      .map((piece) => {
        const words = piece.replace(/ ?\uFFFC\d+/g, '').trim();
        return SAYS.test(words.slice(typedLabel(words)?.[0].length ?? 0)) ? words : piece.replace(/\uFFFC/g, 'picture ');
      });
  }
  const wordsIn = (b: TextBlock, parts = withList(b)) => (isRoom({ ...b, parts }) ? pieces(parts).join(', ') : written(parts));

  /** The teacher said "No boxes here" about this line, or about the table it is in. */
  let closed = false;
  const add = (key: object, name: string | Name, rows: number, before = '') => {
    if (closed) return;
    const who = !named && IS_NAME.test(before.trim().replace(/(?<![\s:.,])[\s:.,]+$/, ''));
    named ||= who;
    found.push({
      key,
      name: typeof name === 'string' ? { of: {}, say: () => name } : name,
      rows,
      who,
      place: cell?.place ?? title,
    });
  };

  const follows = (label: string) =>
    /^(?:a|\d+)$/i.test(label) ||
    (!!cell && !!at.main && !at.letter) ||
    (label.length === 1 && label >= at.letter && label.charCodeAt(0) <= at.to.charCodeAt(0) + 1);
  /** Goes on to the question with this number or letter. */
  function start(label: string, sub = false): void {
    const digits = /\d+(?:\.\d+)*[a-z]?$/i.exec(label)?.[0];
    if (sub) at = { ...at, number: `${at.main} part ${label}` };
    else if (digits) at = { ...nowhere(), number: digits, main: digits };
    else if (follows(label)) at = { ...at, number: at.main + label, letter: label, to: label };
    else if (/^[ivx]+$/.test(label)) at = { ...at, number: `${at.main}${at.letter} ${label}`.trim() };
    else at = { number: label, main: '', letter: label, to: label };
  }
  /** "3b) the slope": a part goes with the number of its question. */
  const answerTo = (text: string, label: string) =>
    `Answer to ${!label ? (cell?.sign ?? '') : at.number.endsWith(label) ? at.number.slice(0, -label.length) : ''}${asked(text)}`;
  /** "Question 1, blank 2 of 3, after or x =", and `alone` when it is the only blank of its question. */
  function counted(context: string, alone = '', of: object = at): Name {
    const { number } = at;
    return {
      of: number ? at : of,
      say: (which) =>
        (!which && alone) ||
        [number && `Question ${number}`, number ? which && `blank ${which}` : `Blank ${which}`.trim(), context]
          .filter(Boolean)
          .join(', '),
    };
  }

  /** For a place to write in with no words of its own, the `k`th of `many` in its line: what stands above it. */
  function roomName(mark = '', k = 0, many = 1): string | Name {
    if (!above) return cell?.name || (mark ? `Question ${mark}` : counted(''));
    const { line, number, below } = above;
    // "____     ____" under "1. dog     2. child" or under two pictures: each has its own words above it.
    const side = many > 1 && !inOrder ? pieces(withList(line)) : [];
    const own =
      side.length === many && (side.every((one) => typedLabel(one)) || !asks(flatText(line.parts))) ? side[k] : undefined;
    const sign = own && !mark && typedLabel(own);
    if (sign) {
      start(sign[1]);
      return counted(`after ${ending(own.slice(sign[0].length))}`, answerTo(own, sign[1]));
    }
    const text = own ?? wordsIn(line, line.parts.slice(0, line.parts.findLastIndex(speaks) + 1)); // without the blank at its end
    // "2. ____" after "1. The war began in ____." is a question of its own.
    if (at.number && /\d/.test(mark) && (hasBlank(line) || (number && at.number !== number))) start(mark);
    const context =
      !inOrder && at.number.startsWith(number)
        ? `${below ? 'before' : 'after'} ${ending(text.slice(typedLabel(text)?.[0].length ?? 0))}`
        : '';
    if (at.number) {
      if (!mark || /\d/.test(mark))
        return {
          ...counted(context, number === at.number ? answerTo(wordsIn(line), label(line)) : ''),
          mark: Number(mark) || undefined,
        };
      if (!follows(mark)) return counted(`after ${mark}`);
      start(mark);
      return counted(context);
    }
    if (mark && !inOrder) return `Answer ${mark}${/\d/.test(mark) ? '' : ')'} to ${asked(text)}`;
    return !inOrder && isLabel(text) && !asks(text) && !isShown(line)
      ? short(text)
      : counted(context, `Answer to ${asked(text)}`, own ? {} : line);
  }

  function blank(b: TextBlock, k: number, room: boolean): void {
    const part = b.parts[k] as Extract<Part, { type: 'blank' }>;
    const from = b.parts.findLastIndex((q, j) => j < k && q.type === 'blank') + 1;
    const to = b.parts.findIndex((q, j) => j > k && q.type === 'blank');
    const near = pieces(b.parts.slice(from, k)).findLast((words) => SAYS.test(words)) ?? '';
    const after = written(b.parts.slice(k + 1, to < 0 ? undefined : to)).split('\t')[0];
    let mark = typedLabel(near)?.[1] ?? (from ? '' : label(b));
    // A line that is only a blank, or a long one, is for more than a word or two. About 80 underscores fill a line in Word.
    const alone = b.parts.every((q) => q === part || (q.type === 'text' && !q.text.trim()));
    const lines = part.raw.split('\n').reduce((sum, line) => sum + Math.max(1, Math.round(line.length / 80)), 0);
    const rows = part.large ? 4 : alone || part.raw.length >= 40 ? Math.min(lines, MOST_ROWS) : 0;
    const places = b.parts.filter((q) => q.type === 'blank');
    if (room) return add(part, roomName(mark, places.indexOf(part), places.length), rows);

    // "3. a) x = ____   b) y = ____" has more than one question on a line.
    let [before, sign] = [near, from ? '' : withNumber({ ...b, parts: [] })];
    for (
      let typed = typedLabel(before);
      typed && ((!from && typed[1] === label(b)) || follows(typed[1]));
      typed = typedLabel(before)
    ) {
      [mark, sign] = [typed[1], typed[0]];
      if (from || mark !== label(b)) start(mark);
      before = before.slice(sign.length);
    }
    const starts = !from || /^\p{Lu}/u.test(before) || /^(?:\s{2}|\t)/.test(flatText(b.parts.slice(from, k)));
    const ends = /:$/.test(before) || (starts && (!after || UNIT.test(after)));
    if (!at.number && ends && isLabel(before.replace(/:$/, ''))) return add(part, short(before), rows, before);
    // "____ 1. The sun is a star." is an answer to all of it, "____ is a star" a word that is left out.
    const whole = (!at.number || !!mark) && (before ? WHOLE.test(before) : !!typedLabel(after) || /^\p{Lu}.*[.?!]$/u.test(after));
    const context = SAYS.test(before) ? `after ${ending(before)}` : SAYS.test(after) ? `before ${short(after)}` : '';
    add(
      part,
      whole ? counted(context, answerTo(`${sign.trim()} ${before || after}`.trim(), mark), b) : counted(context),
      rows,
      before,
    );
  }

  /** For every cell of a table, the number that stands before it in a cell of its own: "1. " or, under question 3, "3a) ". */
  function signsIn(t: TableBlock, mainOf: (cell: Block[]) => string): Map<Block[], string> {
    return new Map(
      t.rows.flatMap((row) => {
        let sign = '';
        return row.map((inside): [Block[], string] => {
          const [b] = inside;
          const before = sign;
          if (b && b.kind !== 'table' && label(b) && (isSign([b]) || isRoom(b)))
            sign = `${/^\p{L}$/u.test(label(b)) ? mainOf(inside) : ''}${b.list?.text ?? typedLabel(written(b.parts))![0].trim()} `;
          return [inside, before];
        });
      }),
    );
  }

  /** The names for the cells of row `r` that have no words of their own: "Distance (m) where Time (s) is 1, table 1, row 3" */
  function cellNames(
    t: TableBlock,
    r: number,
    head: number | undefined,
    signs: Map<Block[], string>,
    questions: Map<Block[], Block[]>,
    mainOf: (cell: Block[]) => string,
    place: string,
  ): (c: number) => string {
    const row = t.rows[r];
    const words = (blocks: Block[] = []) =>
      blocks.some(hasBlank) ? '' : isSign(blocks) ? withNumber(blocks[0] as TextBlock).trim() : wordsOf(blocks); // a cell to fill in names nothing
    const over = (k: number) => (head === undefined ? undefined : t.rows[head][namedBy(t, r, k, head) ?? -1]);
    const says = (cells: Block[][]) =>
      [...row.keys()].filter((k) => cells.includes(row[k]) && words(row[k]) && !ANSWER.test(words(row[k])));
    const matched = says(withoutMatches(row));
    const filled = matched.length ? matched : says(row); // "1. osmosis | a. ____"
    const numbers = filled.filter((k) => isSign(row[k]));
    const places = row.filter((blocks, k) => isEmptyCell(t, r, k) || blocks.some(hasBlank)).length;
    const first = placesFirst(t, r);
    return (c) => {
      const column = short(words(over(c)));
      // Where the columns have names, the first cell says what the row is about. Elsewhere the cell before this one says what
      // goes in it.
      const others =
        [filled.filter((k) => !numbers.includes(k)), numbers]
          .map((cells) => cells.filter((k) => k !== c))
          .find((cells) => cells.length) ?? [];
      const between = numbers.includes(c - 1) && filled.includes(c + 1) && !numbers.includes(c + 1); // "1. | ____ | osmosis"
      const beside =
        (column ? undefined : first || between ? others.find((k) => k > c) : others.findLast((k) => k < c)) ?? others[0] ?? -1;
      const value = short(words(row[beside]));
      const isQuestion = (text: string) => (asks(text) && /\S\s+\S+\s+\S/.test(text)) || (!column && WHOLE.test(text));
      const from = questions.get(row[c]) ?? (value ? row[beside] : column ? over(c)! : []);
      const b = from.find(({ kind }) => kind !== 'picture') ?? from[0];
      const question =
        b &&
        b.kind !== 'table' &&
        !(column && value && isSign([b])) &&
        (label(b) || isSum(b) || ((!column || !value) && signs.get(from)) || isQuestion(flatText(b.parts).trim()))
          ? b
          : undefined;
      if (question && (!value || !column || places < 2))
        return `Answer to ${label(question) ? (/^\p{L}$/u.test(label(question)) ? mainOf(from) : '') : (signs.get(from) ?? '')}${asked(withNumber(question))}`;
      if (!column && FORM_LINE.test(value)) return value;
      if (!column && !value) return `T${place.slice(1)}, column ${columnOf(t, r, c) + 1}`;
      // In a table that runs from left to right the numbers stand on top: "Distance (m) where Time (s) is 1" again.
      const [what, which] = /\p{L}/u.test(column) || !/\p{L}/u.test(value) ? [column, value] : [value, column];
      const kind = short(words(over(beside)));
      return `${column && value ? `${what} ${kind && !question ? `where ${kind} is` : 'for'} ${which}` : column || value}, ${place}`;
    };
  }

  function table(t: TableBlock): void {
    const number = ++tables;
    const outside = [at, above, cell] as const;
    const heads = headsOf(t);
    const { main } = at;
    const questions = questionsIn(t);
    // a), b), c) in the cells are parts of a question in the table, whose number may stand in the cell before it, or of the one
    // above the table.
    const numbers = new Map<Block[], string>();
    for (const row of t.rows) {
      let last = '';
      for (const inside of row)
        numbers.set(inside, (last = inside.map((b) => (b.kind === 'table' ? '' : label(b))).findLast(Boolean) ?? last));
    }
    const mainOf = (inside: Block[]) => numbers.get(questions.get(inside) ?? []) || main;
    const signs = signsIn(t, mainOf);
    const lines = isLines(t); // they go with what stands above the table
    for (const [r, row] of t.rows.entries()) {
      const place = `table ${number}, row ${r + 1}`;
      const nameOf = cellNames(t, r, heads[r], signs, questions, mainOf, place);
      for (const [c, inside] of row.entries()) {
        const name = nameOf(c);
        cell = { place, name: lines ? '' : name, sign: signs.get(inside)! };
        [at, above] = lines ? outside : [cell.sign ? at : { ...nowhere(), main: mainOf(inside) }, undefined];
        if (isEmptyCell(t, r, c))
          add(inside, lines && above && (row.length === 1 || inOrder) ? roomName() : name, 1, c ? wordsOf(row[c - 1]) : '');
        else visit(inside);
      }
    }
    [at, above, cell] = outside;
  }

  function visit(siblings: Block[]): void {
    const outer = closed;
    for (const [i, b] of siblings.entries()) {
      closed = outer || b.answer === null || answers.has(b);
      if (b.kind === 'table') {
        const [only] = b.rows[0];
        if (!isFrame(b)) table(b);
        else if (only.length) visit(only);
        else add(only, roomName(), 3);
        continue;
      }
      const text = flatText(b.parts).trim();
      const number = label(b) || (/^(?:question|problem|q)\.?\s*(\d+)/i.exec(text)?.[1] ?? '');
      const room = isRoom(b) && !b.parts.some((p) => pictures.has(p)); // "[a cat] ____     [a dog] ____"
      const says = !room && !isOption(siblings, i);
      // "Answers" and the lines "1. ____" to "9. ____" after question 9 are an answer sheet, with the numbers of the questions
      // before it.
      const sheet = !number && /\banswers?\b/i.test(text) && !!at.main && lastNumber(siblings, i) === Number(at.main);
      const isTitle = startsNew(b) || b.part;
      if (isTitle) title = short(withNumber(b));
      inOrder = IN_ORDER.test(text) || (inOrder && !isTitle && !asks(text));
      if (number && !b.part && !isOption(siblings, i) && !(room && hasBlank(b))) {
        start(number, b.sub);
        for (const [, letter] of lettered(b) ? even(text).matchAll(/\t\(?([b-z])[.)]\)?\s/gi) : [])
          if (follows(letter)) at.to = letter; // "a) 3x     b) 5x" goes on with "c)"
      } else if (isTitle || FORM_LINE.test(text) || (!cell && isApart(siblings, i))) at = nowhere();
      if (room && picturesLast(siblings, i)) above = { line: siblings[i + 1] as TextBlock, number: '', below: true };
      for (const [k, part] of b.parts.entries()) {
        if (part.type === 'blank') blank(b, k, room);
        if (part.type !== 'math') continue;
        const count = part.mathml.split(MATH_BLANK).length - 1;
        for (let n = 1; n <= count; n++)
          add(
            part,
            `${at.number ? `Question ${at.number}, equation` : 'Equation'} blank${count > 1 ? ` ${n}` : ''}, in ${clip(sayMath(numberBlanks(part.mathml)), 12)}`,
            0,
          );
      }
      if (b.answer) {
        const question = questionFor(siblings, i);
        const from = siblings.indexOf(question);
        const words = wordsIn(
          question,
          isNumberOnly(siblings, from)
            ? [...withList(question), { type: 'text', text: ' ' }, ...(siblings[from + 1] as TextBlock).parts]
            : undefined,
        );
        const over = goesOnWith(siblings, from) ? `${at.number}. ` : ''; // "Answer to 1. Explain how you know."
        add(
          b,
          cell && (ONLY_TICKS.test(words) || isPair(question)) ? cell.name : answerTo(over + words, over ? '' : label(question)),
          b.answer === 3 ? 4 : 1,
        );
      }
      if (sheet) above = undefined;
      else if (
        isShown(b)
          ? questionFor(siblings, i) === b || isNumberOnly(siblings, i - 1)
          : says && !HOUSEKEEPING.test(text) && !FORM_LINE.test(text)
      )
        above = { line: b, number: number && at.number };
    }
    closed = outer;
  }
  visit(blocks);

  const groups = Map.groupBy(found, ({ name }) => name.of);
  // "1. ____ | 3. ____" over "2. ____ | 4. ____" are counted the way they are numbered.
  for (const all of groups.values()) {
    const marks = new Set(all.map(({ name }) => name.mark));
    if (marks.size === all.length && !marks.has(undefined)) all.sort((a, b) => a.name.mark! - b.name.mark!);
  }
  const names = found.map((box) => {
    const all = groups.get(box.name.of)!;
    return box.name.say(all.length > 1 ? `${all.indexOf(box) + 1} of ${all.length}` : '');
  });
  // Two boxes with one name are told apart by where they are, or else counted.
  for (const tell of [(i: number) => found[i].place, (i: number, all: number[]) => `${all.indexOf(i) + 1} of ${all.length}`]) {
    for (const all of Map.groupBy(names.keys(), (i) => names[i].toLowerCase()).values()) {
      if (new Set(all.map((i) => tell(i, all))).size > 1)
        for (const i of all) names[i] = [names[i], tell(i, all)].filter(Boolean).join(WHOLE.test(names[i]) ? ' ' : ', ');
    }
  }
  const boxes: Boxes = new Map();
  for (const [i, { key, rows, who }] of found.entries())
    boxes.set(key, [...(boxes.get(key) ?? []), { name: names[i], rows, ...(who && { who }) }]);
  return boxes;
}
