// Which lines are open questions with no space to answer, so the student page can add a box.
// These are rules of thumb: the teacher can change every one with the 'answer-space' fix.
import { flatText, TICKS } from './text.ts';
import type { Block, Letters, Picture, Problem, TableBlock, TextBlock } from './types.ts';

const ORDERS =
  'explain|describe|define|list|name|state|give|calculate|compute|find|solve|evaluate|simplify|expand|factor(?:i[sz]e)?|prove|show|compare|contrast|discuss|predict|justify|identify|write|translate|summari[sz]e|suggest|outline|estimate|convert|work out|balance|conjugate|determine|draw|sketch|graph|plot|label|differentiate|integrate|round|answer|correct|choose|circle|select|underline|match|rewrite|analy[sz]e|say|tell|put(?=\\b.{0,80}\\bin\\b.{0,20}\\border\\b)';
const starts = (verbs: string) => new RegExp(`(?:^|[.?!:;]\\s+|,\\s+(?:briefly\\s+)?)(?:(?:please|now|then|next|briefly)\\s+)?(?:${verbs})(?:\\s+(?!of\\b)\\S|:|[.!]?$)`, 'i');
const ORDER = starts(ORDERS);
const STARTS = starts(`${ORDERS}|what|why|how|which|who|whose|when|where`);
const LATER = new RegExp(`\\b(?:and|to|then)\\s+(?:${ORDERS})\\b`, 'i');
const THEN_WRITE = /\b(?:and|then)\s+(?:write|explain|describe|draw|list)\b/i;
const HINT = /\?\s+(?:use|refer|look|think|remember|hint)\b[^?]*$/i; // "What do you notice? Use the graph."
const LONG = /\b(?:explain|describe|why|discuss|justify|compare|contrast|paragraph|sentences|reasons|in your own words)\b|\bshow (?:all )?(?:your|all) (?:work|working|steps|reasoning)\b/i;
// Steps to carry out, not questions to answer in writing.
const DO = /^(?:copy|read|put|place|add|turn|open|close|cut|light|measure|fill|pour|wait|use|look|listen|watch|take|make|place|remove|stir|heat|repeat|record|complete|colou?r|glue|stick|fold|connect|check|bring|remember|do not|don't|never|always|wear|wash|collect|set up|study|refer|work with|go|start|press|click)\b/i;
export const HOUSEKEEPING = /^(?:name\b\W*(?:date|class|period|$)|(?:write|put|print) (?:your (?:full )?(?:name|initials|class|date|answers?|work|working)|in|on|neatly)\b|show (?:all )?(?:your|all) (?:work|working|steps)\W*$|find a (?:partner|quiet)|list of\b|(?:learning|lesson) (?:goal|objective|target|intention)|objectives?\b|success criteria|(?:i|we) (?:can|will)\b)/i;
// A line for the teacher or the student to fill in, which answers none of the questions above it.
export const FORM_LINE = /^(?:(?:total|final|your)\s+)?(?:score|total|marks?|grade|points?|signed|signature|parents?|teacher|name(?!\s+\p{L})|date|class)\b/iu;
/** Starts something new: "Complete the table." */
const COMPLETE = /^(?:complete|fill)\b/i;
const TRUE_FALSE = /\btrue\b\W+(?:or\W+)?false\b|\bT\s*(?:\/|or)\s*F\b|\byes\s*(?:\/|or)\s*no\b/i;

// "T   F" or "Yes / No" to circle, before or after the words it is about. A letter on its own only counts as a capital.
const pair = (between: string) => `(?:(?:T|[Tt]rue|TRUE)${between}(?:F|[Ff]alse|FALSE)|(?:Y|[Yy]es|YES)${between}(?:N|[Nn]o|NO))(?![\\p{L}\\d])`;
const [EITHER, OR] = [pair('[\\s/|]+'), pair('\\s+or\\s+')];
const MAYBE = '(?:[\\s/|]+(?:[Nn]ot sure|[Mm]aybe|[Ss]ometimes))?';
const PAIR = `[\\s([]*(?:${EITHER}[\\s)\\].:?-]*|${OR}\\s*(?:[)\\].:?]+\\s*|(?=\\(?\\d)))`; // "True or false questions" goes on
const PAIR_FIRST = new RegExp(`^${PAIR}`, 'u');
const PAIR_LAST = new RegExp(`(?:(?<=[.?!:;,)\\]”"’\\uFFFC] ?)|\\t|[([]) ?(?:${EITHER}${MAYBE}|${OR})[\\s)\\].?]*(?:\\(\\d+ ?(?:marks?|points?|pts?\\.?)\\) ?)?$`, 'u');
const ONLY_PAIR = new RegExp(`^[\\s([]*${EITHER}${MAYBE}[\\s)\\].:?]*$`, 'u');
/** One tab for every wide gap. */
export const even = (text: string) => text.replace(/\s+/g, (gap) => (gap === ' ' ? gap : '\t'));
/** A line without the "T   F" or "Yes / No" at its start or end. */
export const withoutPair = (text: string) => even(text.trim()).replace(PAIR_FIRST, '').replace(PAIR_LAST, '').trim();
const hasPair = (text: string) => /\p{L}/u.test(withoutPair(text)) && withoutPair(text) !== even(text.trim());
export const isPair = (b: Block) => b.kind !== 'table' && ONLY_PAIR.test(words(b));

const TYPED_LABEL = new RegExp(`^\\s*(?:${PAIR}|[\\s\\uFFFC]*(?=\\d))?(?:(?:question|exercise|problem|ex|q)\\.?\\s*)?\\(?(\\d{1,3}[a-z]?|[a-z]|[ivx]{1,4})[.):]\\s*(?=\\s|$|\\uFFFC)`, 'iu');
const TAB_LABEL = /^(\d{1,3})\t\s*(?=\p{L}[^\t]*\s[^\t]*\s)/u; // "1", a tab and a sentence, but not a row of short words with tabs between them

const words = (b: TextBlock) => flatText(b.parts).trim();
export const typedLabel = (text: string) => TYPED_LABEL.exec(text) ?? TAB_LABEL.exec(text);
const bare = (b: TextBlock) => words(b).slice(typedLabel(words(b))?.[0].length ?? 0).trim();
export const label = (b: TextBlock) => (b.list ? (b.list.format === 'bullet' ? '' : b.list.text.replace(/^\(|(?<![^\p{L}\d])[^\p{L}\d]+$/gu, '')) : b.kind === 'paragraph' ? (typedLabel(words(b))?.[1] ?? '') : '');
const lettered = (b: TextBlock) => (b.list ? /Letter$/.test(b.list.format) : /^[a-z]$/i.test(label(b)));
const numbered = (b: Block | undefined) => !!b && b.kind !== 'table' && b.kind !== 'heading' && !!label(b);
/** "5 + 7 =" */
export const isSum = (b: Block | undefined) => !!b && b.kind !== 'table' && b.kind !== 'heading' && /=\s*$/.test(words(b));
const endsAsking = (text: string) => /\?["”’)\]]*$/.test(text);
/** It asks for an answer, or has a place for one. */
export const asksFor = (b: Block) => hasBlank(b) || (b.kind !== 'table' && (QUESTION_MARK.test(words(b)) || ORDER.test(words(b)) || isSum(b) || hasPair(words(b)) || isPair(b)));
/** "1." in a cell of its own only numbers what stands next to it. */
export const isSign = (cell: Block[]) => cell.length === 1 && numbered(cell[0]) && !bare(cell[0] as TextBlock);
const QUESTION_MARK = /\?(?:["”’)\]]|\s|$)/;
export const asks = (text: string) => QUESTION_MARK.test(text) || STARTS.test(text) || LATER.test(text);
export const hasBlank = (b: Block): boolean =>
  b.kind === 'table'
    ? b.rows.some((row, r) => row.some((cell, c) => isEmptyCell(b, r, c) || cell.some(hasBlank)))
    : b.parts.some((p) => p.type === 'blank' || (p.type === 'math' && p.mathml.includes(MATH_BLANK)));
const NUMBERS = /(?<![\p{L}\p{N}])\(?(?:\d{0,3}\p{L}|\d{1,3}|[ivx]{1,4})[.):]/giu;
/** Nothing but room to write in, maybe with a number, its points or "Answer: ____ cm" to it. */
export const isRoom = (b: Block) => b.kind !== 'table' && !b.parts.some(({ type }) => type === 'math') && /^[^\p{L}\p{N}]*(?:(?:your )?answers?\b[^\p{L}\p{N}]*(?:[\p{L}\p{N}]\S*)?)?$/iu.test(words(b).replace(POINTS, '').replace(NUMBERS, ''));
/** "Answer:" only says what goes next to it. */
export const ANSWER = /^(?:your )?answers?\W*$/i;
export const isLine = (b: Block) => hasBlank(b) && isRoom(b);
const isPlace = (b: Block) => isLine(b) || (b.kind !== 'table' && ANSWER.test(words(b)));
/** A table that only sets out places to write: "1. ____ | 2. ____" */
export const isLines = (b: Block) => b.kind === 'table' && b.rows.flat(2).every(isLine);
export const sectionTitle = (b: Block) => b.kind === 'heading' || (b.kind === 'paragraph' && b.parts.every((p) => p.type === 'text' && (p.bold || !p.text.trim())) && !label(b));

const EACH = /\b(?:each|every|following|these|below)\b/i;
const PROBLEMS = /\b(?:do|try|complete|finish|solve|answer|work)\b.{0,60}\b(?:problems?|questions?|exercises?)\b/i;
const ALL_OF_THEM = /\b(?:do|try|complete|finish|solve|answer|work)\b[^.]{0,60}\b(?:problems|questions|exercises)\b/i;
/** "Directions: Answer all questions." asks nothing itself, "Solve these problems: 2x = 10" does. */
const isDirections = (text: string) => ALL_OF_THEM.test(text.split(/[:=]/).at(-1)!);
const FIGURE = /\b(?:pictures?|graphs?|figures?|diagrams?|maps?|charts?|images?|photos?|drawings?|cartoons?|posters?|tables?|formulas?)\b/i;
/** An equation or a picture on a line of its own, under "Solve each equation." or "Do these problems." It is a question itself. */
function isTask(blocks: Block[], i: number): boolean {
  const kind = blocks[i]?.kind;
  if (kind !== 'equation' && kind !== 'picture') return false;
  const above = blocks.slice(0, i).findLast((b) => b.kind !== kind && !isLine(b));
  if (!above || above.kind === 'table') return false;
  const order = words(above);
  const forEach = EACH.test(order) && ORDER.test(order);
  if (kind === 'equation') return forEach;
  // A picture may also go with the question under it, or be what the line above speaks of.
  return !numbered(blocks[i + 1]) && (forEach || PROBLEMS.test(order)) && (/\b(?:each|every)\b/i.test(order) || !FIGURE.test(order));
}

/** How a blank inside an equation is written in MathML. */
export const MATH_BLANK = '<mtext>blank</mtext>';
/** On the student page each blank of an equation gets a number, when there is more than one. */
export function numberBlanks(mathml: string): string {
  const pieces = mathml.split(MATH_BLANK);
  return pieces.length < 3 ? mathml : pieces.reduce((out, piece, k) => `${out}<mtext>blank ${k}</mtext>${piece}`);
}

/** A table with one cell only draws a line around something. */
export const isFrame = ({ rows }: TableBlock) => rows.length === 1 && rows[0].length === 1;

const isProblem = ([first]: Block[]) => numbered(first) || isSum(first);
const pairInRow = (row: Block[][]) => row.some(([first]) => !!first && isPair(first));
/** A row that asks something itself, so it names no columns: "4. Name a river.", "5 + 7 =", or "The sun is a star." next to "T   F". */
const asksItself = (row: Block[][]) => row.some(isProblem) || (pairInRow(row) && row.some(([first]) => !!first && first.kind !== 'table' && /[.?!]["”’)]*$/.test(words(first))));

/** A row with nothing but places to write: empty cells, "____", or "Answer" next to one. */
const isSpace = (table: TableBlock, r: number) => !!table.rows[r]?.some((cell, c) => isEmptyCell(table, r, c) || cell.some(hasBlank)) && table.rows[r].every((cell, c) => isEmptyCell(table, r, c) || (cell.length > 0 && cell.every(isPlace)));
/** "What is iron? | What is salt?" may name two columns, but not when the next row asks something again. */
const onlyAsks = (row: Block[][]) => row.every(([first]) => !!first && first.kind !== 'table' && !numbered(first) && asks(words(first)));
/** A table that only sets out questions or lines side by side or one under the other, so its first row names no columns. */
export function isGrid(table: TableBlock): boolean {
  const { rows, names = 0 } = table;
  const both = [rows[names], rows.find((_, r) => r > names && !isSpace(table, r))];
  return isLines(table) || [asksItself, onlyAsks].some((asked) => both.every((row) => !!row && asked(row)));
}

/** For every row, the one that says what its cells are for: the names of the columns, or what a row of places to write stands under. */
export function headsOf(table: TableBlock): (number | undefined)[] {
  const { rows, names = 0 } = table;
  const usual = isGrid(table) ? undefined : names;
  let near = 0; // the last row with words in it
  return rows.map((row, r) => {
    if (!isSpace(table, r)) near = r;
    // "1. What is iron? | 2. What is salt?" has its space there, and so has "Examples | Non-examples" between two such rows. "Ann | 12" is an example of how to fill in the table.
    const asked = rows[near].every(isProblem) || onlyAsks(rows[near]) || (isSpace(table, near - 1) && rows[near].length === row.length && rows[near].every((cell) => cell.length));
    return near < r && asked ? near : usual;
  });
}

/** The column a cell starts in, counted from 0, also after joined cells. */
export const columnOf = ({ spans }: TableBlock, row: number, cell: number) => spans?.[row].slice(0, cell).reduce((sum, [wide]) => sum + wide, 0) ?? cell;

/** The cell that names the column a cell is in, also when cells are joined. Nothing for the names themselves and the rows above them. */
export function namedBy(table: TableBlock, row: number, cell: number, names = table.names ?? 0): number | undefined {
  const { rows, spans } = table;
  if (row <= names) return;
  if (!spans) return cell < rows[names].length ? cell : undefined;
  const column = columnOf(table, row, cell);
  const at = rows[names].findLastIndex((_, c) => columnOf(table, names, c) <= column);
  return at < 0 || column >= columnOf(table, names, at + 1) ? undefined : at;
}

/** What lettered lines leave empty: the cell after c) in two columns, and those under "1. What is iron?" or a "1." alone when b) and c) have a row each. */
function isByLetters({ rows }: TableBlock, row: number, column: number): boolean {
  if (rows[row]?.[column]?.length !== 0) return false;
  const sign = (r: number, c: number) => isSign(rows[r]?.[c] ?? []);
  const goesOn = isLetter(rows[row - 1]?.[column]?.[0]) || sign(row - 1, column - 1);
  if (goesOn && !sign(row, column - 1) && rows[row].slice(0, column).some(([b]) => isLetter(b))) return true;
  const letter = (r: number) => { const next = rows[r]?.slice(column + 1).find(([first]) => isLetter(first)); return next ? label(next[0] as TextBlock) : ''; };
  let r = row;
  while (!rows[r]?.[column]?.length && letter(r) && (letter(r - 1) ? letter(r - 1) < letter(r) : sign(r - 1, column))) r--;
  return r < row && (asksSomething(rows[r][column]) || sign(r, column - 1));
}
/** A cell a student is meant to fill in: nothing in it, not the leftover of a joined cell or of lettered lines, not the corner between the names of the rows and the columns. */
export function isEmptyCell(table: TableBlock, row: number, column: number): boolean {
  const corner = column === 0 && row <= (table.names ?? 0) && table.rows.length > 1 && table.rows[row].some((cell) => cell.length) && !(table.rows[row].some(isProblem) && table.rows.every(([first]) => !first?.length));
  return table.rows[row][column].length === 0 && table.spans?.[row][column][1] !== 0 && !corner && !isByLetters(table, row, column);
}

// ---- lines a), b), c) under a question: choices with one answer, or parts to answer one by one?
const CHOICE_WORD = /^(?:true|false|yes|no|agree|disagree|always|sometimes|never|both|neither|not sure)\W*$|^(?:all|none) of (?:the|these)\b/i;
const WORD_BANK = /\b(?:word|answer) (?:bank|box|list)\b/i;
const CHOOSES = /\bwhich\b|\b(?:choose|select|pick|tick)\b|\b(?:circle|underline|check|mark|shade|cross out)\b.{0,40}\b(?:answers?|options?|choices?|best|letter|one|apply)\b|\bletter of\b/i;
const MARKS = /\b(?:circle|underline|check|mark|shade|cross out)\b/i; // "Circle the mammal." has choices, "Circle the verb." may have sentences
const ONE_BY_ONE = /\b(?:each|every)\b(?!(?: \S+){1,3} (?:is|are|was|were|has|costs?|gets?|holds?|weighs|measures)\b)/i; // not "if each side is 4 cm"
const THESE = /(?<!\b(?:which|one|any|all|none|some|two) of (?:the )?)\b(?:these|following)\b/i;
export const OPEN = /(?:\b(?:is|are|was|were|be|has|have|had|can|could|will|would|should|may|must|means?|called|named|the|an?|not|except|likely|of|to|by|in|on|at|for|from|with|into|than|as|like|and|or|when|where|if|because|that|which|after|before|during|between|equals?|about)|a\(n\)|=)\s*[:…—–-]*$/i;
// "Round to the nearest ten." does not say what to round. "Simplify 6/8." does.
const NO_OBJECT = new RegExp(`^(?:please\\s+)?(?:${ORDERS}|add|subtract|multiply|divide|complete|finish)(?:\\s+(?:and|or|then)\\s+(?:${ORDERS}|check))?(?:\\s+(?:completely|fully|mentally))?(?:\\s+(?:to|into|for|in|as|by|from|using|with|without|if|whether)\\b[^:=\\uFFFC]*)?\\s*[.:]?$`, 'i');
const TO_FIND = new RegExp(`(?:,\\s+|\\b(?:and|to|then)\\s+)(?:${ORDERS})\\s*:?$`, 'i'); // "Use the graph to find:"
const HOW = /^(?:(?:write|give|round|express|leave|check) (?:your|the|all) (?:final )?answers?|answer (?:in|to|as))\b/i; // "Answer in cm."
export const POINTS = /(?<!\s)\s*[([]\s*\d+(?:\.\d+)?\s*(?:marks?|points?|pts?)\b[^()[\]]*[)\]]\s*$/i;
const GIVEN = /[\d=\uFFFC]|:\s*\S/;
const VALUE = /^(?!\p{L}\()(?:\p{L}\s*=\s*)?[^=+×*÷]*[\d\uFFFC][^=+×*÷]*$/u; // "x = 5" or "12 cm", but not "f(2)"
const EQUATION = /^(?!\p{L}\s*=)[^=]*[^\s=]\s*=\s*[^\s=]/u; // "2x = 10" is a task, "x = 5" an answer
const TWO_WAY = /(?:^|[.:]\s+)(?:is|are|am|was|were|do|does|did|can|could|will|would|should|has|have|had)\b[^.?]*\?$/i;

/** "Select one:" or "2 points" on a line between a question and its choices */
const NOTE = /^\W*(?:(?:choose|select|pick|tick|check|circle|mark|underline)(?:\W+(?:only|one|two|three|\d|all|any|that|apply|of|the|following|best|correct|right|answers?|options?|choices?|letters?|box(?:es)?|ovals?))+|\d+\s*(?:marks?|points?|pts?))\W*$/i;
const ALL_IN_ONE_LINE = /^\s*\(?a[.)].*?\sb[.)]\s/i;
const NEXT_IN_LINE = /(?<!\s)\s+\(?[b-z][.)]\s+/i;
const MOST = 12;

interface Run { question: number; from: number; to: number; lines: TextBlock[]; count: number; are: Letters; sure: boolean }

const isLetter = (b: Block | undefined): b is TextBlock => numbered(b) && lettered(b as TextBlock);
/** The lines in a row of a table. "a." in a cell of its own is one line with the words in the next cell, and a box for that line belongs to those words. */
function linesIn(row: Block[][]): Block[] {
  const wordsAfter = (c: number) => (isSign(row[c] ?? []) && row[c + 1]?.length === 1 && row[c + 1][0].kind !== 'table' && !numbered(row[c + 1][0]) ? (row[c + 1][0] as TextBlock) : undefined);
  return row.flatMap((cell, c) => {
    if (wordsAfter(c - 1)) return [];
    const next = wordsAfter(c);
    if (!next) return cell;
    const [sign] = cell as TextBlock[];
    const line: TextBlock = { ...next, kind: 'paragraph', list: sign.list, parts: [...sign.parts, { type: 'text', text: ' ' }, ...next.parts] };
    joinedFrom.set(line, next);
    return [line];
  });
}
const joinedFrom = new WeakMap<Block, TextBlock>();
/** Lines a), b), c) that a table only sets out side by side. */
function lettersIn(b: Block | undefined): TextBlock[] {
  if (b?.kind !== 'table' || !isLetter(b.rows[0]?.[0]?.[0]) || hasBlank(b)) return [];
  const lines = b.rows.flatMap(linesIn);
  return lines.length > 1 && lines.every(isLetter) && lines.every(bare) ? lines : [];
}
/** Something to look at or to read between a question and its choices. */
const isFigure = (b: Block | undefined) => !!b && (b.kind === 'picture' || b.kind === 'equation' || b.kind === 'table') && !hasBlank(b) && !lettersIn(b).length;
const isNote = (b: Block | undefined): b is TextBlock => b?.kind === 'paragraph' && !numbered(b) && !hasBlank(b) && (NOTE.test(words(b)) || HOUSEKEEPING.test(words(b)));
const asksSomething = (cell: Block[]) => cell.some((b) => numbered(b) || (b.kind !== 'table' && asks(words(b)) && !isNote(b)));
const isReading = (b: Block | undefined) => b?.kind === 'paragraph' && !numbered(b) && !hasBlank(b) && (isNote(b) || (!sectionTitle(b) && /[.!]["”’)]*$/.test(words(b)) && !asks(words(b))));

/** The lettered lines that line `i` stands with, their question, and what they are to it. Not `sure` means the teacher has to say. */
function lettersAt(blocks: Block[], i: number): Run | undefined {
  const cells = lettersIn(blocks[i]);
  const line = cells[0] ?? blocks[i];
  if (!isLetter(line)) return;
  const small = (b: TextBlock) => /^[a-z]/.test(label(b));
  const opens = (k: number) => /^a$/i.test(label(blocks[k] as TextBlock));
  const same = (b: Block | undefined) => isLetter(b) && small(b) === small(line);
  let [from, to] = [i, i];
  while (i - from < MOST && !opens(from) && same(blocks[from - 1])) from--;
  while (to - i < MOST && same(blocks[to + 1]) && !opens(to + 1)) to++;
  const lines = cells.length ? cells : (blocks.slice(from, to + 1) as TextBlock[]);
  if (lines.length > MOST || (lines.length < 2 && !ALL_IN_ONE_LINE.test(words(line)))) return;

  // "3. Find the area." may have a picture, a table or a sentence under it before its choices.
  const leads = (b: Block | undefined): b is TextBlock => !!b && b.kind !== 'table' && !same(b) && !(sectionTitle(b) && !asks(words(b)) && !WORD_BANK.test(words(b))) && !FORM_LINE.test(bare(b));
  const above = (k: number) => { while (isFigure(blocks[k])) k--; return k; };
  let near = above(from - 1);
  while (isNote(blocks[near]) && leads(blocks[above(near - 1)])) near = above(near - 1);
  let far = near;
  while (from - far < MOST && (isFigure(blocks[far]) || isReading(blocks[far]))) far--;
  const at = numbered(blocks[far]) && !isLetter(blocks[far]) ? far : near;
  const question = blocks[at];
  if (!leads(question)) return;
  const options = lines.flatMap((b) => bare(b).split(NEXT_IN_LINE));
  return { question: at, from, to, lines, count: options.length, ...whatAre(lines, options, question, blocks[to + 1], blocks.slice(at + 1, from)) };
}

/** Rules of thumb again. They only decide when the signs all point one way. */
function whatAre(lines: TextBlock[], options: string[], question: TextBlock, next: Block | undefined, between: Block[]): { are: Letters; sure: boolean } {
  const sure = (are: Letters) => ({ are, sure: true });
  const text = bare(question);
  if (question.letters) return sure(question.letters);
  if (options.some((o) => CHOICE_WORD.test(o)) || ONLY_PAIR.test(options.join(' ')) || WORD_BANK.test(text)) return sure('choices');
  if (TRUE_FALSE.test(text) || lines.every((b) => hasBlank(b) || isSum(b) || TICKS.test(words(b)) || hasPair(bare(b)))) return sure('parts');
  if (hasBlank(question)) return sure('choices');

  const asked = text.replace(POINTS, '');
  const sentences = asked.split(/(?<=[.?!])\s+/);
  const last = sentences.findLastIndex((sentence) => !HOUSEKEEPING.test(sentence) && !HOW.test(sentence));
  const sentence = sentences[last] ?? asked;
  const order = ORDER.test(sentence) || (/^(?:what|how|who)\b/i.test(sentence) && !endsAsking(sentence)); // "What is 3/4 of:"
  const choosing = [question, ...between.filter(isNote)].some((b) => CHOOSES.test(bare(b)));
  const shown = between.some((b) => !isNote(b));
  const one = endsAsking(sentence) || HINT.test(asked) || choosing || (OPEN.test(sentence) && !order); // it looks for one answer
  if (!choosing && options.some((o) => QUESTION_MARK.test(o))) return sure('parts');
  const task = (o: string) => QUESTION_MARK.test(o) || (/\s/.test(o) && ORDER.test(o));
  const oneAnswer = !!next && isLine(next) && !numbered(next); // "Answer: ____" under them all
  const parts = ONE_BY_ONE.test(sentence) || /\beach\W*$/i.test(text) || (THESE.test(sentence) && !/:\s*\S/.test(asked))
    || (OPEN.test(sentence) && order) || TO_FIND.test(sentence) || (NO_OBJECT.test(sentence) && !shown && !GIVEN.test(sentences.slice(0, Math.max(last, 0)).join(' ')))
    || (one ? options.every(task) : options.some(task))
    || (options.every((o) => EQUATION.test(o)) && !/\bequations?\b/i.test(sentence)) || options.every((o) => /\p{L}{2}\s*\/\s*\p{L}{2}/u.test(o));
  if ((one || oneAnswer) !== parts) return sure(parts ? 'parts' : 'choices');

  const values = options.every((o) => VALUE.test(o) && o.split(/\s+/).length < 6) && !lines.some((b) => b.parts.some((p) => p.type === 'image'));
  const answers = !LONG.test(sentence) && (values || (order ? (shown || GIVEN.test(asked)) && !/:$/.test(asked) : !/[.!:]["”’)]*$/.test(asked)) || (MARKS.test(sentence) && !options.some((o) => /[.!?]["”’)]*$/.test(o))));
  return { are: answers && !parts ? 'choices' : 'parts', sure: false };
}

/** The lettered lines whose question is block `i`. */
function lettersBelow(blocks: Block[], i: number): Run | undefined {
  let k = i + 1;
  while (k - i < MOST && (isFigure(blocks[k]) || isReading(blocks[k]))) k++;
  const run = lettersAt(blocks, k);
  return run?.question === i ? run : undefined;
}

/** What to ask the teacher about the lettered lines under block `i`, when the rules cannot tell. Nothing for steps and facts, which get no box either way. */
export function unclearLetters(blocks: Block[], i: number): Problem['letters'] {
  const run = lettersBelow(blocks, i);
  if (!run || run.sure || run.lines.length < 2) return;
  const { lines } = run;
  if (run.are === 'parts' && !asks(words(blocks[i] as TextBlock)) && !lines.some((b) => b.answer)) return;
  const first = label(lines[0]);
  const last = run.count > lines.length ? String.fromCharCode(first.charCodeAt(0) + run.count - 1) : lines.map(label).toSorted().at(-1)!; // c) may stand next to a)
  const sign = /^\(?\p{L}\)/u.test(lines[0].list?.text ?? words(lines[0])) ? ')' : '';
  return { range: `${first}${sign} ${run.count === 2 ? 'and' : 'to'} ${last}${sign}`, guess: run.are };
}

/** One of the things to choose from under a question. */
export const isOption = (blocks: Block[], i: number): boolean => {
  const b = blocks[i];
  if (!b || b.kind === 'table' || b.kind === 'heading') return false;
  const text = words(b);
  const above = blocks[i - 1];
  if (!numbered(b) && ((TICKS.test(text) && !asks(text)) || ONLY_PAIR.test(text))) {
    if (!above || above.kind === 'table') return false;
    if (TICKS.test(text)) return numbered(above) || asks(words(above)); // "□ Yes □ No" under its question
    return !sectionTitle(above) && (!asks(bare(above)) || TWO_WAY.test(bare(above))); // "True / False" under "What is a mammal?" starts the next part
  }
  return lettersAt(blocks, i)?.are === 'choices';
};

const pointsDown = (text: string) => /\b(?:below|this|these|following)\b/i.test(text) || NO_OBJECT.test(text);

/** The block a box belongs to: the box sits after the last option or the equation, but answers the question above it. */
export function questionFor(blocks: Block[], i: number): TextBlock {
  const run = lettersAt(blocks, i);
  if (run?.are === 'choices') return blocks[run.question] as TextBlock;
  let at = i;
  while (at > 0 && !isTask(blocks, at) && (blocks[at].kind === 'equation' || blocks[at].kind === 'picture' || isOption(blocks, at)) && blocks[at - 1].kind !== 'table') at--;
  const above = blocks[at] as TextBlock;
  // A picture may be a question itself. Then the line above it has nothing to do with it.
  return blocks[i].kind === 'picture' && !pointsDown(bare(above)) && !asks(words(above)) ? (blocks[i] as TextBlock) : above;
}

const isQuestionItem = (blocks: Block[], i: number) => numbered(blocks[i]) && !isOption(blocks, i);
/** A table with numbered questions in it. */
const asksInside = (b: Block | undefined) => b?.kind === 'table' && b.rows.flat().some(([first]) => numbered(first));
const isOrder = (blocks: Block[], i: number, b: TextBlock) => b.kind === 'paragraph' && !sectionTitle(b) && !isRoom(b) && ORDER.test(words(b)) && !DO.test(words(b)) && !HOUSEKEEPING.test(words(b)) && !isDirections(words(b)) && !isQuestionItem(blocks, i + 1) && !asksInside(blocks[i + 1]) && !pairBelow(blocks, i);
const pairBelow = (blocks: Block[], i: number) => !!blocks[i + 1] && blocks[i + 1].kind !== 'table' && hasPair(words(blocks[i + 1] as TextBlock));

function wantsAnswer(blocks: Block[], i: number, lead: string): boolean {
  const b = blocks[i];
  if (b.kind === 'table' || hasBlank(b) || (b.kind === 'heading' && lettersBelow(blocks, i)?.are !== 'choices')) return false;
  if (b.kind === 'equation' || b.kind === 'picture') return isTask(blocks, i) && !hasBlank(blocks[i + 1] ?? b);
  const text = bare(b);
  if (!text || (HOUSEKEEPING.test(text) && !lettersAt(blocks, i)) || WORD_BANK.test(text)) return false; // "a) I can swim." to translate is no goal
  return (numbered(b) ? itemAsks(blocks, i, b, text, lead) : lineAsks(blocks, i, b, text)) && !hasSpaceBelow(blocks, i);
}

function lineAsks(blocks: Block[], i: number, b: TextBlock, text: string): boolean {
  const run = lettersBelow(blocks, i);
  if (run) return run.are === 'choices';
  if (isNote(b)) return false;
  if (isQuestionItem(blocks, i + 1) || isTask(blocks, i + 1)) return hasPair(text) && !asks(text); // directions above a list of questions
  if (hasPair(text) || isOption(blocks, i + 1) || (isPair(b) && blocks.length === 1)) return true; // a pair alone in a table cell
  if (pairBelow(blocks, i) && (TRUE_FALSE.test(text) || !endsAsking(text))) return false;
  if (endsAsking(text) || isSum(b) || HINT.test(text) || (TICKS.test(text) && !/^[□▢⬜⬚☐[\]\s]+(?:I|we)\b/i.test(text))) return true; // "□ I used capital letters □ I used full stops" is for the student alone
  if (sectionTitle(b) || isDirections(text) || asksInside(blocks[i + 1]) || !/[.:]["”)]*$/.test(text) || /\b(?:each|following|questions|below)\b/i.test(text)) return false;
  return THEN_WRITE.test(text) || (ORDER.test(text) && !DO.test(text) && !/\banswers?\b/i.test(text));
}

function itemAsks(blocks: Block[], i: number, b: TextBlock, text: string, lead: string): boolean {
  if (lettersBelow(blocks, i)?.are === 'choices' || isOption(blocks, i + 1)) return true;
  if (hasParts(blocks, i, b)) return false;
  const run = lettersAt(blocks, i);
  const question = run && (blocks[run.question] as TextBlock);
  if (question?.letters === 'parts' || asks(text) || TRUE_FALSE.test(text) || hasPair(words(b)) || hasPair(text)) return true;
  if (DO.test(text)) return false;
  return !/[.!]$/.test(text) || TRUE_FALSE.test(lead) || (question ? asks(words(question)) : ORDER.test(lead));
}

/** Its parts a) b) c) get the boxes, also when they stand in a table. */
function hasParts(blocks: Block[], i: number, b: TextBlock): boolean {
  if (isTask(blocks, i + 1) || lettersBelow(blocks, i)?.are === 'parts') return true;
  if (EACH.test(words(b)) && asksInside(blocks[i + 1])) return true;
  let k = i + 1;
  while (k < blocks.length && !numbered(blocks[k]) && !sectionTitle(blocks[k])) k++;
  if (!numbered(blocks[k])) return false;
  const next = blocks[k] as TextBlock;
  if (b.list && next.list && next.list.level > b.list.level) return true;
  if (/^i$/i.test(label(next))) return !/^h$/i.test(label(b));
  if (lettered(b)) return !lettered(next) && k === i + 1 && EACH.test(words(b)); // "B. Balance each equation." over questions 4 to 6
  return lettered(next) && /^a$/i.test(label(next));
}

/** A blank or an empty table cell before the next question is this question's space. */
function hasSpaceBelow(blocks: Block[], i: number): boolean {
  const text = bare(blocks[i] as TextBlock);
  const long = LONG.test(text);
  for (let k = i + 1; k < blocks.length; k++) {
    const later = blocks[k];
    if (isLine(later)) return true;
    if (lettersAt(blocks, k)?.are === 'choices') continue; // "d) other: ____" has no room for the other choices
    if (sectionTitle(later) || isQuestionItem(blocks, k) || (later.kind !== 'table' && (FORM_LINE.test(words(later)) || COMPLETE.test(words(later)) || (!DO.test(text) && /\?\s*\uFFFC/.test(words(later)))))) return false; // "Who did it? ____" is the space of "Read the text.", not of "What happened?"
    // A table or equation after the choices is something new, and a gap in a sentence is no room to explain in.
    if (hasBlank(later) && !(long && later.kind !== 'table')) return later.kind === 'paragraph' || !isOption(blocks, i + 1);
    if (later.kind !== 'table' && !isOption(blocks, k) && asks(words(later))) return HOUSEKEEPING.test(words(later)) && blocks.slice(k + 1, k + 2).some((b) => isLine(b) || isLines(b)); // "Show your work." above the line
  }
  return false;
}

/** A row without what its words are matched with: "a. how water moves" next to "1. osmosis" asks nothing itself, also when each cell has a list of them. A blank shows which side it is. */
export function withoutMatches(row: Block[][]): Block[][] {
  const [letters, more] = row.filter((cell) => cell.length && cell.every((b) => isLetter(b) && !isSum(b) && !ORDER.test(bare(b)) && !QUESTION_MARK.test(bare(b))));
  const word = (b: Block) => numbered(b) && !(ORDER.test(bare(b as TextBlock)) && /[\s.]/.test(bare(b as TextBlock))) && !isLetter(b); // "1. compare", but not "1. Solve for x."
  const matched = letters && !more && row.some((cell) => cell.filter(word).length > (letters.length > 1 ? 1 : 0)); // a), b) and c) next to one question are its choices
  return matched ? row.filter((cell) => (cell === letters) === letters.some(hasBlank)) : row;
}

/** For the cells of a table that go on with a question in another cell, that cell: "1. Add." next to "a) 5 + 7 =", or above it. */
export function questionsIn(table: TableBlock): Map<Block[], Block[]> {
  const found = new Map<Block[], Block[]>();
  const opened = new Set<Block[]>();
  const above: (Block[] | undefined)[] = []; // for every column the question that goes on under it
  for (const [r, row] of table.rows.entries()) {
    let [beside, before]: (Block[] | undefined)[] = []; // the question in this row, and the one of the letters just before
    const high = (c: number) => table.spans?.[r][c][1] ?? 1;
    const matched = withoutMatches(row) !== row && !row.some((_, c) => high(c) > 1 || isByLetters(table, r + 1, c)); // a cell with more letters under the first one is no pair
    const places = row.filter((cell) => cell.every(isPlace)).length;
    const over = table.rows[r - 1] ?? [];
    let letters = 0;
    for (const [c, cell] of row.entries()) {
      const from = columnOf(table, r, c);
      const goesOn = (question?: Block[]) => { for (let k = from; k < columnOf(table, r, c + 1); k++) above[k] = question; };
      if (!cell.length && !isEmptyCell(table, r, c)) continue; // left empty by a joined cell or by letters
      if (cell.every(isPlace)) {
        const under = beside ? undefined : (row.length < over.length ? over : [over[c]]).map((inside) => found.get(inside)).find(Boolean);
        let k = r;
        while (under && found.get(table.rows[k - 1]?.[c]) === under) k--;
        const choices = () => lettersAt([...under!, ...asTable(table.rows.slice(k, r).map((cells) => cells[c]))], under!.length)?.are === 'choices';
        // One "Answer: ____" next to a) and b), or under them, is for their question. Under a part it is for that part.
        const question = letters > places || high(c) > 1 ? before : under && (row.length < over.length || choices()) ? under : undefined;
        if (question) found.set(cell, question);
        if (beside) goesOn(beside);
        continue;
      }
      const sign = isSign(row[c - 1] ?? []) ? found.get(row[c - 1]) : undefined; // the question of an "a)" alone before these words
      let question: Block[] | undefined = sign ?? beside ?? above[from] ?? before;
      if (sign) found.set(cell, sign);
      else if (isLetter(cell[0])) {
        if (!question || matched || !(opened.has(question) || /^a$/i.test(label(cell[0])))) continue;
        found.set(cell, question);
        opened.add(question);
        before = question;
        letters += cell.filter(isLetter).length;
      } else {
        const asked: boolean = asksSomething(cell) || (!!beside && isSign(beside)); // "1." may have a cell of its own
        if (!asked && (beside || !cell.some(sectionTitle))) continue; // a picture or "Choose one." between a question and its choices
        if (beside && isSign(beside) && !numbered(cell[0])) above.forEach((inside, k) => { if (inside === beside) above[k] = cell; }); // what stands under "1." goes on with its words
        beside = question = asked ? cell : undefined;
      }
      goesOn(question);
    }
  }
  return found;
}

/** The rows of a table where every question needs a box of its own: not the names of the columns, and not a row with a place to write in it or under it. */
function openRows(table: TableBlock, questions: Map<Block[], Block[]>): Block[][][] {
  const asked = new Set(questions.values());
  const heads = headsOf(table);
  const grid = isGrid(table);
  const asking = ([first]: Block[]) => !!first && first.kind !== 'table' && (numbered(first) || (asks(words(first)) && !/^answers?\b/i.test(words(first))));
  let pairs = false; // words to match, and then maybe "c. a rock" with no word next to it
  return table.rows.map((row) => {
    const rest = row.some((cell) => questions.has(cell)) ? row : pairs && row.flat().every(isLetter) ? [] : withoutMatches(row);
    pairs = rest !== row;
    return rest;
  }).filter((_, r) => {
    const row = table.rows[r];
    const names = r <= (table.names ?? 0) && table.rows.length > 1 && !grid && !asksItself(row) && !row.some((cell) => asked.has(cell));
    const next = table.rows[r + 1];
    const below = isSpace(table, r + 1) && next.length >= row.length && heads[r + 1] === r; // the places under the questions are for them
    return !names && !below && !row.some((cell, c) => isEmptyCell(table, r, c) || (cell.some(hasBlank) && !asking(cell)));
  });
}

const ROOM: Block = { kind: 'paragraph', level: 0, list: null, title: false, parts: [{ type: 'blank', n: 0, raw: '____' }] };
const asTable = (cells: Block[][]): Block[] => (cells.length ? [{ kind: 'table', header: false, merged: false, rows: [cells] }] : []);
/** The cells of a table where every question needs a box, each as a list of lines. Its letters in other cells come after them as a table, and then a line when it or its letters have a place in the table already. */
export function listsOf(table: TableBlock): Map<Block[], Block[]> {
  const questions = questionsIn(table);
  const open = new Set(openRows(table, questions).flat());
  const lists = new Map(Array.from(open).flatMap((cell) => (questions.has(cell) || (questions.size && cell.every(isNote)) ? [] : [[cell, cell]])));
  for (const [question, cells] of Map.groupBy(questions.keys(), (cell) => questions.get(cell)!)) {
    if (!open.has(question) && !cells.some((cell) => open.has(cell))) continue;
    const room = [question, ...cells].every((cell) => open.has(cell)) ? [] : [ROOM];
    const all = [...question, ...asTable(cells.filter((cell) => !cell.every(isPlace))), ...room];
    // Only the letters with no place next to them need a box, but all of them tell whether they are choices. A place of the question is not for its parts.
    const left = cells.filter((cell) => open.has(cell));
    lists.set(question, lettersAt(all, question.length)?.are === 'choices' ? all : [...question, ...asTable(left), ...(linesIn(left).length > 1 ? [] : room)]);
  }
  return lists;
}

/** The line after which the box for question `i` comes: its last choice, or the equation or picture it speaks of. */
function lastOf(blocks: Block[], i: number): number {
  const run = lettersBelow(blocks, i);
  if (run) return blocks[run.to].kind === 'table' ? i : run.to; // no box can stand after a table
  let end = i;
  while (isOption(blocks, end + 1)) end++;
  const b = blocks[i] as TextBlock;
  if (end > i || b.kind === 'equation' || b.kind === 'picture') return end;
  // Two pictures in a row are for two questions, unless this one speaks of both.
  const joins = (next?: Block) => next?.kind === 'equation' || (next?.kind === 'picture' && pointsDown(bare(b)) && (blocks[end].kind !== 'picture' || /\b(?:these|both|compare)\b/i.test(words(b))));
  while (joins(blocks[end + 1])) end++;
  return end;
}

/** The lines that get a box after them, with the lines of space in it. */
function spaces(blocks: Block[], from = 0, to = blocks.length - 1): Map<number, 1 | 3> {
  const found = new Map<number, 1 | 3>();
  let lead = '';
  for (let i = from; i <= to; i++) {
    const b = blocks[i];
    if (b.kind === 'table' || isOption(blocks, i)) continue;
    if (wantsAnswer(blocks, i, lead)) found.set(lastOf(blocks, i), LONG.test(b.kind === 'picture' ? lead : bare(b)) ? 3 : 1);
    if (!numbered(b) && b.kind !== 'equation' && b.kind !== 'picture') lead = words(b);
  }
  return found;
}

const mark = (blocks: Block[], from?: number, to?: number) => spaces(blocks, from, to).forEach((lines, i) => { (joinedFrom.get(blocks[i]) ?? (blocks[i] as TextBlock)).answer = lines; });
export function markQuestions(blocks: Block[]): void {
  for (const [i, b] of blocks.entries()) if (b.kind === 'table') {
    const run = lettersAt(blocks, i);
    if (!run) listsOf(b).forEach((lines) => markQuestions(lines));
    // What the cells ask depends on the question above them, so they are judged like lines under it.
    if (run?.are === 'parts') mark(blocks.toSpliced(i, 1, ...run.lines), run.question, i + run.lines.length - 1);
  }
  mark(blocks);
}

/** The blocks once the teacher has said what the lettered lines under block `i` are. Only those lines get other boxes. */
export function withLetters(blocks: Block[], i: number, letters: Letters): Block[] {
  const said = blocks.with(i, { ...blocks[i], letters } as TextBlock);
  const run = lettersBelow(said, i);
  if (!run) return said; // the lines were taken out in Word since
  const found = spaces(said, i, run.to);
  return said.map((b, k) => {
    if (k !== i && (k < run.from || k > run.to)) return b;
    if (b.kind === 'table') return { ...b, rows: b.rows.map((row) => row.map((cell) => (isSign(cell) ? cell : cell.map((line) => ({ ...line, answer: letters === 'parts' ? 1 : undefined }) as TextBlock)))) };
    const { answer, ...rest } = b;
    return found.has(k) ? { ...rest, answer: found.get(k)! } : rest;
  });
}

/** A picture that may be a question itself: its description asks something, or nobody described it and no line next to it speaks of it. */
function maybeAsks(blocks: Block[], i: number): boolean {
  const pictures = (blocks[i] as TextBlock).parts.filter((p) => p.type === 'image' && !p.decorative) as Picture[];
  if (pictures.every(({ checked, alt }) => checked || /\p{L}{2}.*\s\p{L}{2}/u.test(alt))) return pictures.some(({ alt }) => asks(alt));
  const speaks = (b?: Block) => !!b && b.kind !== 'table' && (FIGURE.test(words(b)) || (/\b(?:this|these|below|above|shown|look)\b/i.test(words(b)) && !PROBLEMS.test(words(b)))); // "Do these problems." speaks of no picture
  // The line above may speak of all the pictures under it, and the line below only of the last one.
  const above = blocks.slice(0, i).findLast((b) => !b.box && b.kind !== 'picture');
  const below = blocks.slice(i + 1).find((b) => !b.box);
  const shows = !!blocks[i - 1] && blocks[i - 1].kind !== 'table' && isQuestionItem(blocks, i - 1) && asks(words(blocks[i - 1] as TextBlock)); // the first picture under "2. Find the area." belongs to it
  const room = !!below && (isLine(below) || (hasBlank(below) && !numbered(below)));
  return blocks.length > 1 && !shows && !room && !speaks(above) && !speaks(below);
}

/** Numbered lines, orders and pictures with nowhere to answer. Some are only steps to follow, so the teacher is told and decides. */
export function withoutSpace(blocks: Block[]): number[] {
  const answered = new Set(blocks.flatMap((b, i) => (b.kind !== 'table' && b.answer ? [questionFor(blocks, i)] : [])));
  const hasBox = (cell: Block[]) => cell.some((b) => hasBlank(b) || (b.kind !== 'table' && b.answer));
  return blocks.flatMap((b, i) => {
    if (b.answer !== undefined) return [];
    if (b.kind === 'table') {
      const gaps = b.rows.some((row, r) => isSpace(b, r) || row.some((_, c) => isEmptyCell(b, r, c))); // then "1." next to nothing but words is an example
      const lists = listsOf(b);
      const asked = new Set(questionsIn(b).values()); // the letters of these may stand in another row
      const lacks = (cell: Block[], row: Block[][]) => withoutSpace(lists.get(cell) ?? []).length && !(isSign(cell) && (gaps || row.some((inside) => hasBox(inside) || asked.has(inside))));
      return lettersAt(blocks, i)?.are !== 'choices' && b.rows.some((row) => !pairInRow(row) && row.some((cell) => lacks(cell, row))) ? [i] : [];
    }
    if (answered.has(b) || (isNote(b) && answered.has(blocks[i - 1] as TextBlock))) return [];
    if (b.kind === 'picture') return maybeAsks(blocks, i) ? [i] : [];
    const asked = isQuestionItem(blocks, i) || isOrder(blocks, i, b) || (b.kind === 'heading' && (!!b.list || TYPED_LABEL.test(words(b))) && endsAsking(words(b)));
    return !asked || hasBlank(b) || hasParts(blocks, i, b) || hasSpaceBelow(blocks, i) ? [] : [i];
  });
}
