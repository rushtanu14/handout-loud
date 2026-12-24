// One fix by the teacher -> a new worksheet. The old one is never changed, so undo means keeping it.
import { safeMathml } from './mathml.ts';
import { cutBlanks, textBlocks, type TextPart, typedMath, wordsAround } from './text.ts';
import type { Block, Fix, Part, Path, TableBlock, TextBlock, Worksheet } from './types.ts';

function blockIn(blocks: Block[], [i, row, column, ...rest]: Path): Block {
  const block = blocks[i];
  if (!block) throw new RangeError('There is no block at this path.');
  if (row === undefined) return block;
  const cell = block.kind === 'table' ? block.rows[row]?.[column] : undefined;
  if (!cell) throw new RangeError('There is no table cell at this path.');
  return blockIn(cell, rest);
}
export const blockAt = (worksheet: Worksheet, path: Path) => blockIn(worksheet.blocks, path);

function swap(blocks: Block[], [i, row, column, ...rest]: Path, next: Block): Block[] {
  if (row === undefined) return blocks.with(i, next);
  const table = blocks[i] as TableBlock;
  const cells = table.rows[row];
  return blocks.with(i, { ...table, rows: table.rows.with(row, cells.with(column, swap(cells[column], rest, next))) });
}

export function applyFix(worksheet: Worksheet, path: Path, fix: Fix): Worksheet {
  const block = blockAt(worksheet, path);
  return { ...worksheet, blocks: swap(worksheet.blocks, path, fixed(worksheet, block, fix)) };
}

function fixed(worksheet: Worksheet, block: Block, fix: Fix): Block {
  if (fix.kind === 'header-row') {
    if (block.kind !== 'table') throw new TypeError('Only a table has a header row.');
    return { ...block, header: true, names: fix.row ?? block.names };
  }
  if (block.kind === 'table') throw new TypeError('Point this fix at a block inside the table.');
  if (fix.kind === 'heading') return { ...block, kind: 'heading', level: fix.level, title: false };
  if (fix.kind === 'answer-space') return { ...block, answer: fix.lines };

  const part = block.parts[fix.part];
  if (fix.kind === 'equation') return withEquation(block, fix.part, { type: 'math', mathml: safeMathml(fix.mathml), problems: [] });
  if (fix.kind === 'reword') {
    if (part?.type !== 'text') throw new TypeError('Only words can be reworded.');
    let n = Math.max(0, ...Array.from(textBlocks(worksheet.blocks), (b) => b.block.parts).flat().map((p) => (p.type === 'blank' ? p.n : 0)));
    const [from, to] = wordsAround(block.parts, fix.part);
    const run = block.parts.slice(from, to) as TextPart[];
    const look = Object.fromEntries(Object.entries(run[0]).filter(([key, value]) => run.every((words) => words[key as keyof TextPart] === value)));
    return { ...block, parts: block.parts.toSpliced(from, to - from, ...cutBlanks([{ ...look, type: 'text', text: fix.text }], () => ++n)) };
  }
  if (part?.type !== 'image') throw new TypeError('Only a picture can be described.');
  const described = fix.kind === 'describe' ? { alt: fix.text.trim(), decorative: false, checked: true as const } : { alt: '', decorative: true };
  return { ...block, parts: block.parts.with(fix.part, { ...part, ...described }) };
}

function withEquation(block: TextBlock, at: number, equation: Part): TextBlock {
  const part = block.parts[at];
  if (!part || part.type === 'blank') throw new TypeError('There is nothing here to turn into an equation.');
  const typed = typedMath(block.parts);
  let parts = block.parts.with(at, equation);
  if (part.type === 'text' && typed && at >= typed.from[0] && at <= typed.to[0]) {
    const [first, start] = typed.from;
    const [last, end] = typed.to;
    const cut = (k: number, from: number, to?: number) => {
      const p = block.parts[k];
      return p.type === 'text' && p.text.slice(from, to) ? [{ ...p, text: p.text.slice(from, to) }] : [];
    };
    parts = block.parts.toSpliced(first, last - first + 1, ...cut(first, 0, start), equation, ...cut(last, end));
  }
  const alone = parts.every((p) => p.type === 'math' || (p.type === 'text' && !p.text.trim()));
  return { ...block, parts, kind: alone && (block.kind === 'picture' || block.kind === 'paragraph') ? 'equation' : block.kind };
}

/** Where each block of a worksheet is in a later copy of the same file, for the blocks that did not change. Their fixes still fit. */
export function sameBlocks(was: Block[], now: Block[]): Map<number, number> {
  // Numbers and answer space depend on the lines around a block, so they do not count as a change.
  const text = (block: Block) => JSON.stringify(block, (key, value) => (['n', 'id', 'answer', 'number'].includes(key) ? undefined : key === 'list' ? value?.level : value));
  const places = Map.groupBy(now.keys(), (i) => text(now[i]));
  return new Map(was.flatMap((block, i): [number, number][] => {
    const at = places.get(text(block))?.shift();
    return at === undefined ? [] : [[i, at]];
  }));
}

/** The new id of each picture and equation in those blocks. Adding something higher up changes them all. */
export function sameParts(was: Block[], now: Block[]): Map<number, number> {
  const ids = (block: Block) => Array.from(textBlocks([block]), (b) => b.block.parts).flat().flatMap((part) => ('id' in part && part.id !== undefined ? [part.id] : []));
  return new Map(Array.from(sameBlocks(was, now), ([i, at]) => {
    const later = ids(now[at]);
    return ids(was[i]).map((id, k): [number, number] => [id, later[k]]);
  }).flat());
}
