// Every answer box on the student page, and the name it is heard by. The page writes the boxes and the preview says them, so the two cannot differ.
import { ownWords, sayMath } from './listen.ts';
import { ANSWER, asks, columnOf, even, FORM_LINE, hasBlank, headsOf, HOUSEKEEPING, isEmptyCell, isFrame, isLine, isLines, isOption, isPair, isRoom, isSign, isSum, label, MATH_BLANK, namedBy, numberBlanks, OPEN, placesFirst, POINTS, questionFor, questionsIn, sectionTitle, typedLabel, withoutMatches, withoutPair } from './questions.ts';
import { MOST_ROWS } from './student.ts';
import { clip, flatText, ONLY_TICKS, withoutTicks } from './text.ts';
import type { Block, Part, TableBlock, TextBlock } from './types.ts';

export interface Box {
  name: string;
  /** Lines to write on. 0 is a gap inside a sentence. */
  rows: number;
  /** The student writes their own name here. */
  who?: true;
}
/** Looked up by what the box stands for: a blank, an equation with blanks in it, an empty table cell, or the block with answer space after it. */
export type Boxes = Map<object, Box[]>;

/** The name of a box, given which one of its question it is: "2 of 3", or nothing when there is only one. `mark`: the number the teacher gave its line. */
interface Name { of: object; mark?: number; say: (which: string) => string }

const IS_NAME = /^(?:(?:your|student|student's|pupil|full|first|print|my)\s+)*name$/i;
const SAYS = /[\p{L}\p{N}]/u;
const WHOLE = /[.?!]["”’)\]]*$/; // a sentence or a question that is over
const UNIT = /^[^\s(]+(?<![.?!])$/; // "cm" after a blank

/** The words as written, for names: the screen reader turns signs into speech itself. Only math needs putting into words. A wide gap is one tab. */
export const written = (parts: Part[]) => parts.map((p) => (p.type === 'text' ? even(p.text) : p.type === 'math' ? ` ${sayMath(p.mathml)} ` : p.type === 'image' ? ` ${ownWords(p.alt)} ` : ' blank ')).join('').replace(/\s+/g, (gap) => (gap.includes('\t') ? '\t' : ' ')).trim();
const wordsOf = (blocks: Block[]) => blocks.map((b) => (b.kind === 'table' ? '' : written(b.parts))).join(' ').trim();
const withNumber = (b: TextBlock) => `${b.list && b.list.format !== 'bullet' ? `${b.list.text} ` : ''}${written(b.parts)}`;
/** What is asked, without its points and what there is to choose from: "T   F", "□ Yes □ No", "A. 5   B. 8" or the "a. leaving a union" that stands across from it. */
function asked(text: string): string {
  const all = withoutTicks(withoutPair(text));
  const sign = typedLabel(all)?.[0] ?? '';
  const question = withoutPair(all.slice(sign.length)).replace(/(?<=\S)\s+\(?(?:a[.)]\s.{1,80}?\s\(?b|1\)\s.{1,80}?\s\(?2)[.)]\s.*$/i, '').replace(/(?<![.?!:])\t\(?[a-z][.)]\s.*$/i, '').replace(POINTS, '').replace(/,$/, '');
  return clip(SAYS.test(question) ? `${sign.trim()} ${question}`.trim() : text, 12);
}
const short = (text: string) => clip(text, 6).replace(/(?<![.:,;])[.:,;]$/, '');
/** The last words before a blank, from the sentence it stands in. */
const ending = (text: string) => text.replace(POINTS, '').trim().replace(/^.*[.?!]["”’)\]]*\s+(?=\S)/, '').split(/\s+/).slice(-6).join(' ').replace(/^[,.;:)]+ |[:,.]$/g, '');
/** "Speed", but not "The speed is" or "Explain why". */
const isLabel = (text: string) => /^\p{Lu}$/u.test(text) || (/\p{L}{2}/u.test(text) && text.split(/\s+/).length < 5 && !WHOLE.test(text) && !OPEN.test(text));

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
  const found: { key: object; name: Name; rows: number; who: boolean; place: string }[] = [];
  const nowhere = () => ({ number: '', main: '', letter: '' });
  /** What a teacher calls the question at hand: "3", or "3b" for one of its parts. Letters start again under every number. */
  let at = nowhere();
  /** The last line that says something, or the last picture that is a question itself, with its number when it has one of its own. */
  let above: { line: TextBlock; picture: number; number: string } | undefined;
  let title = '';
  /** Inside a table: where, what a box without words of its own is called there, and the number when that has a cell of its own. */
  let cell: { place: string; name: string; sign: string } | undefined;
  let [tables, pictures] = [0, 0];
  let named = false;

  const add = (key: object, name: string | Name, rows: number, before = '') => {
    const who = !named && IS_NAME.test(before.trim().replace(/(?<![\s:.,])[\s:.,]+$/, ''));
    named ||= who;
    found.push({ key, name: typeof name === 'string' ? { of: {}, say: () => name } : name, rows, who, place: cell?.place ?? title });
  };

  const follows = (label: string) => /^(?:a|\d+)$/i.test(label) || (!!cell && !!at.main && !at.letter) || label.charCodeAt(0) === at.letter.charCodeAt(0) + 1;
  /** Goes on to the question with this number or letter. */
  function start(label: string, sub = false): void {
    const digits = /\d+(?:\.\d+)*[a-z]?$/i.exec(label)?.[0];
    if (sub) at = { ...at, number: `${at.main} part ${label}` };
    else if (digits) at = { number: digits, main: digits, letter: '' };
    else if (follows(label)) at = { ...at, number: at.main + label, letter: label };
    else if (/^[ivx]+$/.test(label)) at = { ...at, number: `${at.main}${at.letter} ${label}`.trim() };
    else at = { number: label, main: '', letter: label };
  }
  /** "3b) the slope": a part goes with the number of its question. */
  const answerTo = (text: string, label: string) => `Answer to ${!label ? (cell?.sign ?? '') : at.number.endsWith(label) ? at.number.slice(0, -label.length) : ''}${asked(text)}`;
  /** "Question 1, blank 2 of 3, after or x =", and `alone` when it is the only blank of its question. */
  function counted(context: string, alone = '', of: object = at): Name {
    const { number } = at;
    return { of: number ? at : of, say: (which) => (!which && alone) || [number && `Question ${number}`, number ? which && `blank ${which}` : `Blank ${which}`.trim(), context].filter(Boolean).join(', ') };
  }

  /** For a place to write in with no words of its own: what stands above it. */
  function roomName(mark = ''): string | Name {
    if (!above) return cell?.name || (mark ? `Question ${mark}` : counted(''));
    const { line, picture, number } = above;
    const text = written(line.parts.slice(0, line.parts.findLastIndex(speaks) + 1)) || `picture ${picture}`; // without the blank at its end
    // "2. ____" after "1. The war began in ____." is a question of its own.
    if (at.number && /\d/.test(mark) && (hasBlank(line) || (number && at.number !== number))) start(mark);
    const context = at.number.startsWith(number) ? `after ${ending(text.slice(typedLabel(text)?.[0].length ?? 0))}` : '';
    if (at.number) {
      if (!mark || /\d/.test(mark)) return { ...counted(context, number === at.number ? answerTo(withNumber(line), label(line)) : ''), mark: Number(mark) || undefined };
      if (!follows(mark)) return counted(`after ${mark}`);
      start(mark);
      return counted(context);
    }
    if (mark) return `Answer ${mark}${/\d/.test(mark) ? '' : ')'} to ${asked(text)}`;
    return isLabel(text) && !asks(text) && !isShown(line) ? short(text) : counted(context, `Answer to ${asked(text)}`, line);
  }

  function blank(b: TextBlock, k: number, room: boolean): void {
    const part = b.parts[k] as Extract<Part, { type: 'blank' }>;
    const from = b.parts.findLastIndex((q, j) => j < k && q.type === 'blank') + 1;
    const to = b.parts.findIndex((q, j) => j > k && q.type === 'blank');
    const near = written(b.parts.slice(from, k)).split('\t').findLast((words) => SAYS.test(words)) ?? '';
    const after = written(b.parts.slice(k + 1, to < 0 ? undefined : to)).split('\t')[0];
    let mark = typedLabel(near)?.[1] ?? (from ? '' : label(b));
    // A line that is only a blank, or a long one, is for more than a word or two. About 80 underscores fill a line in Word.
    const alone = b.parts.every((q) => q === part || (q.type === 'text' && !q.text.trim()));
    const lines = part.raw.split('\n').reduce((sum, line) => sum + Math.max(1, Math.round(line.length / 80)), 0);
    const rows = alone || part.raw.length >= 40 ? Math.min(lines, MOST_ROWS) : 0;
    if (room) return add(part, roomName(mark), rows);

    // "3. a) x = ____   b) y = ____" has more than one question on a line.
    let [before, sign] = [near, from ? '' : withNumber({ ...b, parts: [] })];
    for (let typed = typedLabel(before); typed && ((!from && typed[1] === label(b)) || follows(typed[1])); typed = typedLabel(before)) {
      [mark, sign] = [typed[1], typed[0]];
      if (from || mark !== label(b)) start(mark);
      before = before.slice(sign.length);
    }
    const ends = /:$/.test(before) || ((!from || /^\p{Lu}/u.test(before)) && (!after || UNIT.test(after)));
    if (!at.number && ends && isLabel(before.replace(/:$/, ''))) return add(part, short(before), rows, before);
    // "____ 1. The sun is a star." is an answer to all of it, "____ is a star" a word that is left out.
    const whole = (!at.number || !!mark) && (before ? WHOLE.test(before) : !!typedLabel(after) || /^\p{Lu}.*[.?!]$/u.test(after));
    const context = SAYS.test(before) ? `after ${ending(before)}` : SAYS.test(after) ? `before ${short(after)}` : '';
    add(part, whole ? counted(context, answerTo(`${sign.trim()} ${before || after}`.trim(), mark), b) : counted(context), rows, before);
  }

  /** For every cell of a table, the number that stands before it in a cell of its own: "1. " or, under question 3, "3a) ". */
  function signsIn(t: TableBlock, mainOf: (cell: Block[]) => string): Map<Block[], string> {
    return new Map(t.rows.flatMap((row) => {
      let sign = '';
      return row.map((inside): [Block[], string] => {
        const [b] = inside;
        const before = sign;
        if (b && b.kind !== 'table' && label(b) && (isSign([b]) || isRoom(b))) sign = `${/^\p{L}$/u.test(label(b)) ? mainOf(inside) : ''}${b.list?.text ?? typedLabel(written(b.parts))![0].trim()} `;
        return [inside, before];
      });
    }));
  }

  /** The names for the cells of row `r` that have no words of their own: "Distance (m) where Time (s) is 1, table 1, row 3" */
  function cellNames(t: TableBlock, r: number, head: number | undefined, signs: Map<Block[], string>, questions: Map<Block[], Block[]>, mainOf: (cell: Block[]) => string, place: string): (c: number) => string {
    const row = t.rows[r];
    const words = (blocks: Block[] = []) => (blocks.some(hasBlank) ? '' : isSign(blocks) ? withNumber(blocks[0] as TextBlock).trim() : wordsOf(blocks)); // a cell to fill in names nothing
    const over = (k: number) => (head === undefined ? undefined : t.rows[head][namedBy(t, r, k, head) ?? -1]);
    const says = (cells: Block[][]) => [...row.keys()].filter((k) => cells.includes(row[k]) && words(row[k]) && !ANSWER.test(words(row[k])));
    const matched = says(withoutMatches(row));
    const filled = matched.length ? matched : says(row); // "1. osmosis | a. ____"
    const numbers = filled.filter((k) => isSign(row[k]));
    const places = row.filter((blocks, k) => isEmptyCell(t, r, k) || blocks.some(hasBlank)).length;
    const first = placesFirst(t, r);
    return (c) => {
      const column = short(words(over(c)));
      // Where the columns have names, the first cell says what the row is about. Elsewhere the cell before this one says what goes in it.
      const others = [filled.filter((k) => !numbers.includes(k)), numbers].map((cells) => cells.filter((k) => k !== c)).find((cells) => cells.length) ?? [];
      const between = numbers.includes(c - 1) && filled.includes(c + 1) && !numbers.includes(c + 1); // "1. | ____ | osmosis"
      const beside = (column ? undefined : first || between ? others.find((k) => k > c) : others.findLast((k) => k < c)) ?? others[0] ?? -1;
      const value = short(words(row[beside]));
      const isQuestion = (text: string) => (asks(text) && /\S\s+\S+\s+\S/.test(text)) || (!column && WHOLE.test(text));
      const from = questions.get(row[c]) ?? (value ? row[beside] : column ? over(c)! : []);
      const b = from.find(({ kind }) => kind !== 'picture') ?? from[0];
      const question = b && b.kind !== 'table' && !(column && value && isSign([b])) && (label(b) || isSum(b) || ((!column || !value) && signs.get(from)) || isQuestion(flatText(b.parts).trim())) ? b : undefined;
      if (question && (!value || !column || places < 2)) return `Answer to ${label(question) ? (/^\p{L}$/u.test(label(question)) ? mainOf(from) : '') : (signs.get(from) ?? '')}${asked(withNumber(question))}`;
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
    // a), b), c) in the cells are parts of a question in the table, whose number may stand in the cell before it, or of the one above the table.
    const numbers = new Map<Block[], string>();
    for (const row of t.rows) {
      let last = '';
      for (const inside of row) numbers.set(inside, (last = inside.map((b) => (b.kind === 'table' ? '' : label(b))).findLast(Boolean) ?? last));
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
        if (isEmptyCell(t, r, c)) add(inside, name, 1, c ? wordsOf(row[c - 1]) : '');
        else visit(inside);
      }
    }
    [at, above, cell] = outside;
  }

  function visit(siblings: Block[]): void {
    for (const [i, b] of siblings.entries()) {
      if (b.kind === 'table') {
        const [only] = b.rows[0];
        if (!isFrame(b)) table(b);
        else if (only.length) visit(only);
        else add(only, roomName(), 3);
        continue;
      }
      const text = flatText(b.parts).trim();
      const number = label(b) || (/^(?:question|problem|q)\.?\s*(\d+)/i.exec(text)?.[1] ?? '');
      const room = isRoom(b);
      const says = !room && !isOption(siblings, i);
      // "Answers" and the lines "1. ____" to "9. ____" after question 9 are an answer sheet, with the numbers of the questions before it.
      const sheet = !number && /\banswers?\b/i.test(text) && !!at.main && lastNumber(siblings, i) === Number(at.main);
      const isTitle = sectionTitle(b) || b.part;
      if (isTitle) title = short(withNumber(b));
      if (number && !b.part && !isOption(siblings, i) && !(room && hasBlank(b))) start(number, b.sub);
      else if (isTitle || FORM_LINE.test(text)) at = nowhere();
      for (const [k, part] of b.parts.entries()) {
        if (part.type === 'image' && !part.decorative) pictures++;
        if (part.type === 'blank') blank(b, k, room);
        if (part.type !== 'math') continue;
        const count = part.mathml.split(MATH_BLANK).length - 1;
        for (let n = 1; n <= count; n++) add(part, `${at.number ? `Question ${at.number}, equation` : 'Equation'} blank${count > 1 ? ` ${n}` : ''}, in ${clip(sayMath(numberBlanks(part.mathml)), 12)}`, 0);
      }
      if (b.answer) {
        const question = questionFor(siblings, i);
        const words = withNumber(question);
        const only = !SAYS.test(words.slice(typedLabel(words)?.[0].length ?? 0)); // "a)" and a picture
        add(b, cell && (ONLY_TICKS.test(words) || isPair(question)) ? cell.name : answerTo(only ? `${words} picture ${pictures}`.trim() : words, label(question)), b.answer === 3 ? 4 : 1);
      }
      if (sheet) above = undefined;
      else if (isShown(b) ? questionFor(siblings, i) === b : says && !HOUSEKEEPING.test(text) && !FORM_LINE.test(text)) above = { line: b, picture: pictures, number: number && at.number };
    }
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
      if (new Set(all.map((i) => tell(i, all))).size > 1) for (const i of all) names[i] = [names[i], tell(i, all)].filter(Boolean).join(WHOLE.test(names[i]) ? ' ' : ', ');
    }
  }
  const boxes: Boxes = new Map();
  for (const [i, { key, rows, who }] of found.entries()) boxes.set(key, [...(boxes.get(key) ?? []), { name: names[i], rows, ...(who && { who }) }]);
  return boxes;
}
