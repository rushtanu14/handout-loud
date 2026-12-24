// What one press can put right, and what only the teacher can. One press is for what is certain: a blind student cannot see that the
// paper said something else.
import type { Box, Boxes } from './boxes.ts';
import { applyFix, blockAt } from './fix.ts';
import { review, say } from './listen.ts';
import { ANSWER, FORM_LINE, isPair, isSum, label } from './questions.ts';
import { raisedMath } from './raised.ts';
import { flatText, typedMath } from './text.ts';
import type { Block, Fix, Path, Problem, TextBlock, Worksheet } from './types.ts';

/** Spots of one kind that are put right together. */
export interface Group {
  kind: 'boxes' | 'math' | 'heading';
  /** One for every answer box, which the student page has by itself, so it needs no fix. The other fixes work in the order they are in. */
  spots: { path: Path; problem?: Problem; fix?: Fix }[];
  /** What is heard on the line of the first one, before and after. For the boxes that is the first question, not the line for the name. */
  was: string;
  now: string;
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
  return say(blockAt(worksheet, path.slice(0, -2)), { boxes }).split('\n')[path.at(-2)! + 1];
}

/** "Part B", but not "Directions:", "Name", "Answer" or "1. Solve for x". */
function isHeading(block: TextBlock): boolean {
  const text = flatText(block.parts).trim();
  return !/:\W*$/.test(text) && !FORM_LINE.test(text) && !ANSWER.test(text) && !label(block) && !isSum(block) && !isPair(block);
}

/** The fix for a spot, where nobody could have meant anything else. */
function certain(block: Block, { code, part, found, suggest }: Problem): Fix | undefined {
  if (block.kind === 'table') return;
  if (code === 'fake-heading' && isHeading(block)) return { kind: 'heading', level: suggest! };
  const typed = code === 'typed-math' && typedMath(block.parts).find(({ text, from }) => text === found && from[0] === part);
  const mathml = typed && raisedMath(block.parts, typed);
  if (mathml) return { kind: 'equation', part: part!, mathml, found };
}

/** Everything a blind student would miss, in two piles. */
export function groupsOf(worksheet: Worksheet, boxes: Boxes): { sure: Group[]; yours: { path: Path; problem: Problem }[] } {
  const spots = review(worksheet).blocks.flatMap(({ path: line, problems }) =>
    problems.filter(({ code }) => code !== 'blank').map((problem) => { // every blank has its box
      const path = problem.at ?? line;
      return { path, problem, fix: certain(blockAt(worksheet, path), problem) };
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
    sure: [...group('boxes', all.map(({ path }) => ({ path })), all.filter(({ path }) => path.join() !== name)), ...group('math', math), ...group('heading', ofKind('heading'))],
    yours: spots.filter(({ fix }) => !fix).map(({ path, problem }) => ({ path, problem })),
  };
}
