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
    const look = Object.fromEntries(Object.entries(run[0]).filter(([key, value]) => key !== 'struck' && run.every((words) => words[key as keyof TextPart] === value)));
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

/**
 * Where each block of a worksheet is in a later copy of the same file, for the blocks that did not change. Their fixes still fit.
 * A line that is there once is known by its words. One that comes back, such as "Use the red line." under every graph, is known by its
 * place between those, and only when it is there as often as before. Words for one graph must never land under another.
 */
export function sameBlocks(was: Block[], now: Block[]): Map<number, number> {
  // Numbers and answer space depend on the lines around a block, so they do not count as a change.
  const text = (block: Block) => JSON.stringify(block, (key, value) => (['n', 'answer', 'number'].includes(key) ? undefined : key === 'list' ? value?.level : value));
  const [before, after] = [was.map(text), now.map(text)];
  const places = new Map<number, number>();
  const between = (lines: string[], from: number, to: number) => Map.groupBy(Array.from(lines.slice(from + 1, to).keys(), (k) => from + 1 + k), (i) => lines[i]);
  function match([i, at]: number[], [j, to]: number[], most = Infinity) {
    const here = between(after, at, to);
    for (const [line, copies] of between(before, i, j)) if (copies.length <= most && here.get(line)?.length === copies.length) copies.forEach((n, k) => places.set(n, here.get(line)![k]));
  }
  const [top, end] = [[-1, -1], [was.length, now.length]];
  match(top, end, 1);

  const known = [top, ...places, end];
  const order = known.map(([, at]) => at).sort((a, b) => a - b);
  const next = new Map(order.map((at, k) => [at, order[k + 1]]));
  for (const [k, below] of known.slice(1).entries()) {
    const above = known[k];
    if (next.get(above[1]) !== below[1]) continue; // these two are not next to each other any more
    match(above, below);
    // A file that only got longer or shorter at the top or the end still has the lines next to that.
    if ((above === top) === (below === end)) continue;
    const shift = above === top ? below[1] - below[0] : above[1] - above[0];
    const both = [...before.keys()].slice(above[0] + 1, below[0]).filter((n) => n + shift > above[1] && n + shift < below[1]);
    if (both.every((n) => before[n] === after[n + shift])) for (const n of both) places.set(n, n + shift);
  }
  return new Map([...places].sort(([a], [b]) => a - b));
}
