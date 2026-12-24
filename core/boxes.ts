// Every answer box on the student page, and the name it is heard by. The page writes the boxes and the preview says them, so the two cannot differ.
import { sayMath } from './listen.ts';
import { columnOf, hasBlank, isEmptyCell, isFrame, isGrid, MATH_BLANK, namedBy, numberBlanks, questionFor } from './questions.ts';
import { MOST_ROWS } from './student.ts';
import { clip, flatText, LONE_LABEL, ONLY_TICKS } from './text.ts';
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

const IS_NAME = /^(?:(?:your|student|student's|pupil|full|first|print|my)\s+)*name$/i;

/** The words as written, for names: the screen reader turns signs into speech itself. Only math needs putting into words. */
export const written = (parts: Part[]) => parts.map((p) => (p.type === 'text' ? p.text : p.type === 'math' ? ` ${sayMath(p.mathml)} ` : p.type === 'image' ? ` ${p.alt} ` : ' blank ')).join('').replace(/\s+/g, ' ').trim();
const wordsOf = (blocks: Block[]) => blocks.map((b) => (b.kind === 'table' ? '' : written(b.parts))).join(' ').trim();
const withNumber = (b: TextBlock) => `${b.list && b.list.format !== 'bullet' ? `${b.list.text} ` : ''}${written(b.parts)}`;

/** What a place to write in with no words of its own is for: the last line above it that says something. */
function spaceFor(siblings: Block[], block: Block): string {
  const above = siblings.slice(0, siblings.indexOf(block)).findLast((b) => b.kind !== 'table' && (/\p{L}{2}/u.test(flatText(b.parts)) || b.kind === 'equation')) as TextBlock | undefined;
  return above ? `, space for ${clip(withNumber(above))}` : '';
}

export function boxesOf(blocks: Block[]): Boxes {
  const boxes: Boxes = new Map();
  let blanks = 0;
  let tables = 0;
  let named = false;
  const add = (key: object, name: string, rows: number, before = '') => {
    const who = !named && IS_NAME.test(before.trim().replace(/(?<![\s:.,])[\s:.,]+$/, ''));
    named ||= who;
    boxes.set(key, [...(boxes.get(key) ?? []), { name, rows, ...(who && { who }) }]);
  };

  function blank(block: TextBlock, k: number, siblings: Block[], where: string): void {
    const part = block.parts[k] as Extract<Part, { type: 'blank' }>;
    const start = block.parts.findLastIndex((q, j) => j < k && q.type === 'blank') + 1;
    const stop = block.parts.findIndex((q, j) => j > k && q.type === 'blank');
    const said = written(block.parts.slice(start, k));
    const lone = LONE_LABEL.test(said); // "A." says which box it is, but not what goes in it
    const before = lone ? '' : said;
    const after = written(block.parts.slice(k + 1, stop < 0 ? undefined : stop));
    const which = (lone ? said : !said && !start && block.list?.format !== 'bullet' ? (block.list?.text ?? '') : '').replace(/[^\p{L}\p{N}]/gu, '');
    const context = /[\p{L}\p{N}]/u.test(before) ? `, after ${before.split(' ').slice(-6).join(' ').replace(/[:,.]$/, '')}`
      : /[\p{L}\p{N}]/u.test(after) && !LONE_LABEL.test(after) ? `, before ${clip(after, 6)}`
      : `${which && `, after ${which}`}${where ? '' : spaceFor(siblings, block)}`;
    // A line that is only a blank, or a long one, is for more than a word or two. About 80 underscores fill a line in Word.
    const alone = block.parts.every((q) => q === part || (q.type === 'text' && !q.text.trim()));
    const lines = part.raw.split('\n').reduce((sum, line) => sum + Math.max(1, Math.round(line.length / 80)), 0);
    add(part, `Blank ${++blanks}${context}${where && `, ${where}`}`, alone || part.raw.length >= 40 ? Math.min(lines, MOST_ROWS) : 0, before);
  }

  function table(t: TableBlock): void {
    const number = ++tables;
    const grid = isGrid(t);
    for (const [r, row] of t.rows.entries()) for (const [c, cell] of row.entries()) {
      const by = grid ? undefined : namedBy(t, r, c);
      const names = by === undefined ? [] : t.rows[t.names ?? 0][by];
      const column = names.some(hasBlank) ? '' : clip(wordsOf(names), 6); // a cell to fill in names nothing
      const empty = isEmptyCell(t, r, c);
      const beside = !c ? '' : !grid ? wordsOf(row[0]) : empty ? wordsOf(row[c - 1]) : ''; // a question is not named by the one next to it
      const place = [`table ${number}`, `row ${r + 1}`, clip(beside, 6), column || `column ${columnOf(t, r, c) + 1}`].filter(Boolean).join(', ');
      if (empty) add(cell, `Answer for ${place}`, 1, c ? wordsOf(row[c - 1]) : '');
      else visit(cell, place);
    }
  }

  function visit(siblings: Block[], where: string): void {
    for (const [i, b] of siblings.entries()) {
      if (b.kind === 'table') {
        const [cell] = b.rows[0];
        if (!isFrame(b)) table(b);
        else if (cell.length) visit(cell, where);
        else add(cell, `Answer${spaceFor(siblings, b)}`, 3);
        continue;
      }
      for (const [k, part] of b.parts.entries()) {
        if (part.type === 'blank') blank(b, k, siblings, where);
        if (part.type !== 'math') continue;
        const count = part.mathml.split(MATH_BLANK).length - 1;
        for (let n = 1; n <= count; n++) add(part, `Equation blank${count > 1 ? ` ${n}` : ''}, in ${clip(sayMath(numberBlanks(part.mathml)), 20)}`, 0);
      }
      if (!b.answer) continue;
      const asked = withNumber(questionFor(siblings, i));
      add(b, where && ONLY_TICKS.test(asked) ? `Answer for ${where}` : `Answer to ${clip(asked, 12)}${where && `, ${where}`}`, b.answer === 3 ? 4 : 1);
    }
  }

  visit(blocks, '');
  return boxes;
}
