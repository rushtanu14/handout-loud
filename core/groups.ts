// What one press can put right, and what only the teacher can. One press is for what is certain: a blind student cannot see that the
// paper said something else.
import type { Box, Boxes } from './boxes.ts';
import { applyFix, blockAt, ends } from './fix.ts';
import { review, say, sayCell, tableLines } from './listen.ts';
import { asks, DO, FORM_WORDS, isPair, label } from './questions.ts';
import { raisedMath } from './raised.ts';
import { clip, flatText, textBlocks, typedMath } from './text.ts';
import type { Block, Fix, Path, Problem, TableBlock, TextBlock, Worksheet } from './types.ts';

/** Spots of one kind that are put right together. */
export interface Group {
  kind: 'boxes' | 'minus' | 'math' | 'heading';
  /** One for every answer box, which the student page has by itself, so it needs no fix. The other fixes work in the order they are in. */
  spots: { path: Path; problem?: Problem; fix?: Fix }[];
  /** What is heard on the line of the first one, before and after. For the boxes that is the first question, not the line for the name. */
  was: string;
  now: string;
}

/** The same two lines, both from shortly before the first word that differs, so a long one shows what changes in it. */
export function fromChange({ was, now }: Group) {
  const [a, b] = [was, now].map((line) => line.split(' '));
  const from = Math.max(0, ends(a, b, (x, y) => x === y)[0] - 2);
  return { cut: from ? '... ' : '', lines: [a, b].map((words) => clip(words.slice(from).join(' '), 12)) };
}

/** Every answer box from the top of the worksheet to its end, with the way to its line, or to the empty cell it fills. */
function* boxesIn(blocks: Block[], boxes: Boxes, above: Path = []): Generator<{ path: Path; box: Box }> {
  const at = (key: object, path: Path) => (boxes.get(key) ?? []).map((box) => ({ path, box }));
  for (const [i, block] of blocks.entries()) {
    const path = [...above, i];
    if (block.kind !== 'table') for (const key of [...block.parts, block]) yield* at(key, path);
    else for (const [r, row] of block.rows.entries()) for (const [c, cell] of row.entries()) {
      yield* at(cell, [...path, r, c]);
      yield* boxesIn(cell, boxes, [...path, r, c]);
    }
  }
}

/** What is heard on a line, and for an empty cell on its row of the table. */
function heardAt(worksheet: Worksheet, path: Path, boxes?: Boxes): string {
  if (path.length % 3) return say(blockAt(worksheet, path), { boxes });
  const table = blockAt(worksheet, path.slice(0, -2)) as TableBlock;
  const lines = tableLines(table, { boxes }); // with its boxes a frame around one cell has no rows
  return (lines[path.at(-2)! + 1] ?? lines[0]).map(({ before, cell }) => before + (cell ? sayCell(table, cell, { boxes }) : '')).join(', ');
}

/** Whether a bold line can only be a heading: "Part B" or "Study Guide", but not "Directions:", "1. Forces", "Read the text" or "x = 5". */
function isHeading(blocks: ReturnType<typeof review>['blocks'], i: number, level: number): boolean {
  const block = blocks[i].block as TextBlock;
  const text = flatText(block.parts).trim();
  if (/:\W*$/.test(text)) return false;
  if (block.title) return true; // Word's own style for it
  const long = text.split(/\s+/).slice(1).filter((word) => word.length > 3);
  const order = (asks(text) || DO.test(text)) && !(long.length && long.every((word) => /^\p{Lu}\p{Ll}/u.test(word)));
  if (order || /^\P{L}*\p{Ll}|=/u.test(text) || label(block) || isPair(block)) return false;
  // Above the title of the page there is nothing but the line for the name.
  if (level === 1 && !blocks.some(({ block }) => block.kind === 'heading' && block.level === 1)) return Array.from(textBlocks(blocks.slice(0, i).map((above) => above.block)), (above) => flatText(above.block.parts)).every((above) => !/\p{L}/u.test(above) || FORM_WORDS.test(above));
  // Any other one stands under a title and over something. Bold lines in a row may be a list of words.
  const suggested = (k: number) => blocks[k]?.problems.find(({ code }) => code === 'fake-heading')?.suggest ?? 0;
  return blocks.slice(0, i).some((above, k) => above.block.kind === 'heading' || suggested(k)) && i + 1 < blocks.length && suggested(i + 1) < 2 && suggested(i - 1) < 2;
}

/** The equation for typed math, where nobody could have meant another one. */
function equation(block: Block, { code, part, from, found }: Problem): Fix | undefined {
  if (block.kind === 'table') return;
  const typed = code === 'typed-math' && typedMath(block.parts).find(({ from: [k, offset] }) => k === part && offset === from);
  const mathml = typed && raisedMath(block.parts, typed);
  if (mathml) return { kind: 'equation', part: part!, mathml, found };
}

/** Whether the dash stands behind the number of a question, as in "1 - 8 + 3 = ____" with "2 - 4 + 9 = ____" under it. "5 - 1 = ____" and "6 - 1 = ____" have no numbers. */
function isNumber(blocks: Block[], i: number, { id }: Problem): boolean {
  const at = (k: number) => (blocks[k]?.kind === 'table' ? NaN : Number(/^\s*(\d{1,2})\s?[-–—]\s(?!\s*[\d.\uFFFC]+\s*=)/.exec(flatText((blocks[k] as TextBlock | undefined)?.parts ?? []))?.[1]));
  return !id && (at(i - 1) === at(i) - 1 || at(i + 1) === at(i) + 1);
}

/** Everything a blind student would miss, in two piles. `left` are the problems that the teacher left as they are, by the number of their line. */
export function groupsOf(worksheet: Worksheet, boxes: Boxes, left: (line: number, problem: Problem) => boolean = () => false): { sure: Group[]; yours: { path: Path; problem: Problem }[] } {
  const { blocks } = review(worksheet);
  const spots = blocks.flatMap(({ path: line, problems }, i) =>
    problems.filter((problem) => problem.code !== 'blank' && !left(i, problem)).map((problem) => { // every blank has its box
      const { at: path = line, code, suggest: level = 1 } = problem;
      const heading: Fix | false = code === 'fake-heading' && isHeading(blocks, i, level) && { kind: 'heading', level };
      const minus: Fix | false = code === 'minus' && !(path === line && isNumber(worksheet.blocks, i, problem)) && { kind: 'minus', part: problem.part!, from: problem.from! };
      return { path, problem, fix: heading || minus || equation(blockAt(worksheet, path), problem) };
    }));
  function group(kind: Group['kind'], spots: Group['spots'], examples = spots): Group[] {
    if (!spots.length) return [];
    const after = spots.reduce((sheet, { path, fix }) => (fix ? applyFix(sheet, path, fix) : sheet), worksheet);
    const { path } = examples.find(({ path }) => heardAt(worksheet, path)) ?? spots[0]; // on a line with nothing but a blank there is nothing to hear yet
    return [{ kind, spots, was: heardAt(worksheet, path), now: heardAt(after, path, kind === 'boxes' ? boxes : undefined) }];
  }
  const all = Array.from(boxesIn(worksheet.blocks, boxes));
  const name = all.find(({ box }) => box.who)?.path.join();
  const ofKind = (kind: Fix['kind']) => spots.filter(({ fix }) => fix?.kind === kind);
  // An equation moves what comes after it on its line, so there the last one goes first.
  const math = [...Map.groupBy(ofKind('equation'), ({ path }) => path.join()).values()].flatMap((line) => line.reverse());
  return {
    // A minus moves nothing on its line, so it goes before the equations.
    sure: [...group('boxes', all.map(({ path }) => ({ path })), all.filter(({ path }) => path.join() !== name)), ...group('minus', ofKind('minus')), ...group('math', math), ...group('heading', ofKind('heading'))],
    yours: spots.filter(({ fix }) => !fix).map(({ path, problem }) => ({ path, problem })),
  };
}
