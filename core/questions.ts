// Which lines are open questions with no space to answer, so the student page can add a box.
// These are rules of thumb: the teacher can change every one with the 'answer-space' fix.
import { flatText, TICKS } from './text.ts';
import type { Block, TableBlock, TextBlock } from './types.ts';

const ORDERS =
  'explain|describe|define|list|name|state|give|calculate|compute|find|solve|evaluate|simplify|expand|factor(?:i[sz]e)?|prove|show|compare|contrast|discuss|predict|justify|identify|write|translate|summari[sz]e|suggest|outline|estimate|convert|work out|balance|conjugate|determine|draw|sketch|graph|plot|label|differentiate|integrate|round|answer|correct|choose|circle|select|underline|rewrite|analy[sz]e|say|tell|put(?=\\b.{0,80}\\bin\\b.{0,20}\\border\\b)';
const starts = (verbs: string) => new RegExp(`(?:^|[.?!:;]\\s+|,\\s+(?:briefly\\s+)?)(?:(?:please|now|then|next|briefly)\\s+)?(?:${verbs})(?:\\s+(?!of\\b)\\S|:|[.!]?$)`, 'i');
const ORDER = starts(ORDERS);
const STARTS = starts(`${ORDERS}|what|why|how|which|who|whose|when|where`);
const LATER = new RegExp(`\\b(?:and|to|then)\\s+(?:${ORDERS})\\b`, 'i');
const THEN_WRITE = /\b(?:and|then)\s+(?:write|explain|describe|draw|list)\b/i;
const HINT = /\?\s+(?:use|refer|look|think|remember|hint)\b[^?]*$/i; // "What do you notice? Use the graph."
const LONG = /\b(?:explain|describe|why|discuss|justify|compare|contrast|paragraph|sentences|reasons|in your own words)\b|\bshow (?:all )?(?:your|all) (?:work|working|steps|reasoning)\b/i;
// Steps to carry out, not questions to answer in writing.
const DO = /^(?:copy|read|put|place|add|turn|open|close|cut|light|measure|fill|pour|wait|use|look|listen|watch|take|make|place|remove|stir|heat|repeat|record|complete|colou?r|glue|stick|fold|connect|check|bring|remember|do not|don't|never|always|wear|wash|collect|set up|study|refer|work with|go|start|press|click)\b/i;
const HOUSEKEEPING = /^(?:name\b\W*(?:date|class|period|$)|(?:write|put|print) (?:your (?:full )?(?:name|initials|class|date|answers?|work|working)|in|on|neatly)\b|show (?:all )?(?:your|all) (?:work|working|steps)\W*$|find a (?:partner|quiet)|list of\b|(?:learning|lesson) (?:goal|objective|target|intention)|objectives?\b|success criteria|(?:i|we) (?:can|will)\b)/i;
// A line for the teacher or the student to fill in, which answers none of the questions above it.
const FORM_LINE = /^(?:(?:total|final|your)\s+)?(?:score|total|marks?|grade|points?|signed|signature|parents?|teacher|name|date|class)\b/i;
/** Starts something new: "Complete the table." */
const COMPLETE = /^(?:complete|fill)\b/i;
// A line with parts to work out, though it asks nothing itself: "Complete these sums."
const TASKS = /^(?:complete|work|add|subtract|multiply|divide|fill|finish|copy|measure)\b/i;
const CHOICE_WORD = /^(?:true|false|yes|no|agree|disagree|always|sometimes|never|both|neither|not sure)\W*$|^(?:all|none) of (?:the|these)\b/i;
const TRUE_FALSE = /\btrue\b\W+(?:or\W+)?false\b|\bT\s*(?:\/|or)\s*F\b/i;
const CHOOSE = /\b(?:which|choose|circle|select|pick|tick)\b/i;
const TYPED_LABEL = /^\s*(?:(?:question|exercise|problem|ex|q)\.?\s*)?\(?(\d{1,3}|[a-z]|[ivx]{1,4})[.):]\s*(?=\s|$|\uFFFC)/i;
const ALL_IN_ONE_LINE = /^\s*\(?a[.)].*?\sb[.)]\s/i;

const words = (b: TextBlock) => flatText(b.parts).trim();
const bare = (b: TextBlock) => words(b).replace(TYPED_LABEL, '').trim();
const label = (b: TextBlock) => (b.list ? (b.list.format === 'bullet' ? '' : b.list.text.replace(/(?<![^\p{L}\d])[^\p{L}\d]+$/u, '')) : b.kind === 'paragraph' ? (TYPED_LABEL.exec(words(b))?.[1] ?? '') : '');
const lettered = (b: TextBlock) => (b.list ? /Letter$/.test(b.list.format) : /^[a-z]$/i.test(label(b)));
const numbered = (b: Block | undefined) => !!b && b.kind !== 'table' && b.kind !== 'heading' && !!label(b);
/** "5 + 7 =" */
const isSum = (b: Block | undefined) => !!b && b.kind !== 'table' && b.kind !== 'heading' && /=\s*$/.test(words(b));
const endsAsking = (text: string) => /\?["”’)\]]*$/.test(text);
export const asks = (text: string) => /\?(?:["”’)\]]|\s|$)/.test(text) || STARTS.test(text) || LATER.test(text);
export const hasBlank = (b: Block): boolean =>
  b.kind === 'table'
    ? b.rows.some((row, r) => row.some((cell, c) => isEmptyCell(b, r, c) || cell.some(hasBlank)))
    : b.parts.some((p) => p.type === 'blank' || (p.type === 'math' && p.mathml.includes(MATH_BLANK)));
const sectionTitle = (b: Block) => b.kind === 'heading' || (b.kind === 'paragraph' && b.parts.every((p) => p.type === 'text' && (p.bold || !p.text.trim())) && !label(b));

const EACH = /\b(?:each|every|following|these|below)\b/i;
/** An equation on a line of its own, under "Solve each equation." It is a question itself. */
function isTask(blocks: Block[], i: number): boolean {
  if (blocks[i]?.kind !== 'equation') return false;
  const above = blocks.slice(0, i).findLast((b) => b.kind !== 'equation');
  return !!above && above.kind !== 'table' && EACH.test(words(above)) && ORDER.test(words(above));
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

/** A table that only sets out numbered questions side by side, so its first row names no columns. */
export const isGrid = ({ rows, names = 0 }: TableBlock) => [rows[names], rows[names + 1]].every((row) => row?.some(([first]) => numbered(first) || isSum(first)));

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

/** A cell a student is meant to fill in: nothing in it, not the leftover of a joined cell, not the corner above the row names. */
export function isEmptyCell(table: TableBlock, row: number, column: number): boolean {
  const corner = column === 0 && row <= (table.names ?? 0) && table.rows.length > 1 && table.rows[row].some((cell) => cell.length);
  return table.rows[row][column].length === 0 && table.spans?.[row][column][1] !== 0 && !corner;
}

const isOption = (blocks: Block[], i: number): boolean => {
  const b = blocks[i];
  if (!b || b.kind === 'table' || b.kind === 'heading') return false;
  const above = blocks[i - 1];
  if (TICKS.test(words(b)) && !asks(words(b))) return !numbered(b) && !!above && above.kind !== 'table' && (numbered(above) || asks(words(above))); // "□ Yes □ No" under its question
  if (!lettered(b) || asks(bare(b))) return false;
  let first = i;
  while (first > 0 && i - first < 12 && numbered(blocks[first - 1]) && lettered(blocks[first - 1] as TextBlock)) first--;
  const alone = first === i && !(numbered(blocks[i + 1]) && lettered(blocks[i + 1] as TextBlock));
  if (alone && !ALL_IN_ONE_LINE.test(words(b))) return false;
  const parent = blocks[first - 1];
  if (!parent || i - first === 12 || parent.kind === 'table' || (sectionTitle(parent) && !endsAsking(words(parent)))) return false;
  const question = bare(parent);
  if (endsAsking(question) || CHOOSE.test(question) || hasBlank(parent) || CHOICE_WORD.test(bare(blocks[first] as TextBlock))) return true;
  // "A car goes 100 m in 5 s." has parts under it. "The capital of Peru is" has choices.
  return !asks(question) && !TASKS.test(question) && !/[.!]$/.test(question);
};

/** The block a box belongs to: the box sits after the last option or the equation, but answers the question above it. */
export function questionFor(blocks: Block[], i: number): TextBlock {
  let at = i;
  while (at > 0 && !isTask(blocks, at) && (blocks[at].kind === 'equation' || blocks[at].kind === 'picture' || isOption(blocks, at)) && blocks[at - 1].kind !== 'table') at--;
  return blocks[at] as TextBlock;
}

const isQuestionItem = (blocks: Block[], i: number) => numbered(blocks[i]) && !isOption(blocks, i);
const isOrder = (blocks: Block[], i: number, b: TextBlock) => b.kind === 'paragraph' && !sectionTitle(b) && ORDER.test(words(b)) && !DO.test(words(b)) && !HOUSEKEEPING.test(words(b)) && !isQuestionItem(blocks, i + 1);

function wantsAnswer(blocks: Block[], i: number, lead: string): boolean {
  const b = blocks[i];
  if (b.kind === 'table' || b.kind === 'heading' || b.kind === 'picture' || hasBlank(b)) return false;
  if (b.kind === 'equation') return isTask(blocks, i) && !hasBlank(blocks[i + 1] ?? b);
  const text = bare(b);
  if (!text || HOUSEKEEPING.test(text)) return false;
  return (numbered(b) ? itemAsks(blocks, i, b, text, lead) : lineAsks(blocks, i, b, text)) && !hasSpaceBelow(blocks, i);
}

function lineAsks(blocks: Block[], i: number, b: TextBlock, text: string): boolean {
  if (isQuestionItem(blocks, i + 1) || isTask(blocks, i + 1)) return false; // directions above a list of questions
  if (isOption(blocks, i + 1)) return endsAsking(text) || CHOOSE.test(text);
  if (endsAsking(text) || isSum(b) || HINT.test(text) || (TICKS.test(text) && !/^[□▢⬜⬚☐[\]\s]+(?:I|we)\b/i.test(text))) return true; // "□ I used capital letters □ I used full stops" is for the student alone
  if (sectionTitle(b) || !/[.:]["”)]*$/.test(text) || /\b(?:each|following|questions|below)\b/i.test(text)) return false;
  return THEN_WRITE.test(text) || (ORDER.test(text) && !DO.test(text) && !/\banswers?\b/i.test(text));
}

function itemAsks(blocks: Block[], i: number, b: TextBlock, text: string, lead: string): boolean {
  if (isOption(blocks, i + 1)) return true;
  if (hasParts(blocks, i, b)) return false;
  if (asks(text) || TRUE_FALSE.test(text)) return true;
  if (DO.test(text)) return false;
  return !/[.!]$/.test(text) || TRUE_FALSE.test(lead) || ORDER.test(lead);
}

/** Its parts a) b) c) get the boxes. */
function hasParts(blocks: Block[], i: number, b: TextBlock): boolean {
  if (isTask(blocks, i + 1)) return true;
  let k = i + 1;
  while (k < blocks.length && !numbered(blocks[k]) && !sectionTitle(blocks[k])) k++;
  if (!numbered(blocks[k])) return false;
  const next = blocks[k] as TextBlock;
  return (lettered(next) && !lettered(b) && /^a$/i.test(label(next))) || (!!b.list && !!next.list && next.list.level > b.list.level);
}

/** A blank or an empty table cell before the next question is this question's space. */
function hasSpaceBelow(blocks: Block[], i: number): boolean {
  const long = LONG.test(bare(blocks[i] as TextBlock));
  for (let k = i + 1; k < blocks.length; k++) {
    const later = blocks[k];
    if ((later.kind === 'paragraph' || later.kind === 'list item') && hasBlank(later) && !/[\p{L}\p{N}]/u.test(bare(later))) return true; // only a line to write on, maybe numbered
    if (sectionTitle(later) || isQuestionItem(blocks, k) || (later.kind !== 'table' && (FORM_LINE.test(words(later)) || COMPLETE.test(words(later))))) return false;
    // A table or equation after the choices is something new, and a gap in a sentence is no room to explain in.
    if (hasBlank(later) && !(long && later.kind !== 'table')) return later.kind === 'paragraph' || !isOption(blocks, i + 1);
    if (later.kind !== 'table' && !isOption(blocks, k) && asks(words(later))) return false;
  }
  return false;
}

/** The rows of a table where every question needs a box of its own: not the names of the columns, and not a row with a place to write in it. */
function openRows(table: TableBlock): Block[][][] {
  const asking = ([first]: Block[]) => !!first && first.kind !== 'table' && (numbered(first) || (asks(words(first)) && !/^answers?\b/i.test(words(first))));
  return table.rows.filter((row, r) => {
    const names = r <= (table.names ?? 0) && table.rows.length > 1 && !row.some(([first]) => numbered(first) || isSum(first));
    return !names && !row.some((cell, c) => isEmptyCell(table, r, c) || (cell.some(hasBlank) && !asking(cell)));
  });
}

export function markQuestions(blocks: Block[]): void {
  let lead = '';
  for (const [i, b] of blocks.entries()) {
    if (b.kind === 'table') {
      openRows(b).flat().forEach(markQuestions);
      continue;
    }
    if (isOption(blocks, i)) continue;
    if (wantsAnswer(blocks, i, lead)) {
      const text = bare(b);
      let end = i;
      while (isOption(blocks, end + 1)) end++;
      if (end === i && b.kind !== 'equation') {
        const joins = (kind?: Block['kind']) => kind === 'equation' || (kind === 'picture' && /\b(?:below|this|these|following)\b/i.test(text));
        while (joins(blocks[end + 1]?.kind)) end++;
      }
      (blocks[end] as TextBlock).answer = LONG.test(text) ? 3 : 1;
    }
    if (!numbered(b) && b.kind !== 'equation' && b.kind !== 'picture') lead = words(b);
  }
}

/** Numbered lines and orders with nowhere to answer. Some are only steps to follow, so the teacher is told and decides. */
export function withoutSpace(blocks: Block[]): number[] {
  const answered = new Set(blocks.flatMap((b, i) => (b.kind !== 'table' && b.answer ? [questionFor(blocks, i)] : [])));
  return blocks.flatMap((b, i) => {
    if (b.kind === 'table') return openRows(b).flat().some((cell) => withoutSpace(cell).length) ? [i] : [];
    const asked = isQuestionItem(blocks, i) || isOrder(blocks, i, b) || (b.kind === 'heading' && (!!b.list || TYPED_LABEL.test(words(b))) && endsAsking(words(b)));
    if (!asked || b.answer !== undefined || answered.has(b)) return [];
    return hasBlank(b) || hasParts(blocks, i, b) || hasSpaceBelow(blocks, i) ? [] : [i];
  });
}
