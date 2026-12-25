// One fix by the teacher -> a new worksheet. The old one is never changed, so undo means keeping it.
import { safeMathml } from './mathml.ts';
import { label, listsOf, withBlanks, withLetters } from './questions.ts';
import { columnsAt } from './spaced.ts';
import { cutBlanks, sameLook, textBlocks, type TextPart, typedMath, wordsAround } from './text.ts';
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

/**
 * `change` gets the blocks at the end of the path, and which of them it is about. After those of a table cell come the lettered
 * lines that go with it.
 */
function swap(blocks: Block[], [i, row, column, ...rest]: Path, change: (siblings: Block[], i: number) => Block[]): Block[] {
  if (row === undefined) return change(blocks, i);
  const table = blocks[i] as TableBlock;
  const cell = table.rows[row][column];
  const lines = listsOf(table).get(cell) ?? cell;
  const changed = swap(lines, rest, change);
  const [was, letters] = [lines, changed].map((list) =>
    list.slice(cell.length).flatMap((b) => (b.kind === 'table' ? b.rows[0] : [])),
  );
  const now = new Map([
    [cell, changed.slice(0, cell.length)],
    ...was.map((inside, k): [Block[], Block[]] => [inside, letters[k]]),
  ]);
  return blocks.with(i, { ...table, rows: table.rows.map((cells) => cells.map((inside) => now.get(inside) ?? inside)) });
}

/** What the fix of that name does to each line of two columns. */
export function columnSteps(worksheet: Worksheet, path: Path): { path: Path; fix: Extract<Fix, { kind: 'reword' }> }[] {
  const cell =
    path.length > 1 ? (blockAt(worksheet, path.slice(0, -3)) as TableBlock).rows[path.at(-3)!][path.at(-2)!] : worksheet.blocks;
  return (columnsAt(cell, path.at(-1)!)?.lines ?? []).map(([part, text], k) => ({
    path: path.with(-1, path.at(-1)! + k),
    fix: { kind: 'reword', part, text },
  }));
}

/**
 * "1. 5 + 3 =    2. 6 + 2 =": each problem of the line got a place of its own when the file was read. The file does not say how
 * large, so the teacher can.
 */
export const isSideBySide = (b: Block) =>
  b.kind !== 'table' &&
  !!label(b) &&
  b.parts.filter((part) => part.type === 'blank').length > 1 &&
  b.parts.some((part) => part.type === 'blank' && part.added);

export function applyFix(worksheet: Worksheet, path: Path, fix: Fix): Worksheet {
  if (fix.kind === 'columns')
    return columnSteps(worksheet, path).reduce((now, step) => applyFix(now, step.path, step.fix), worksheet);
  const block = blockAt(worksheet, path);
  return {
    ...worksheet,
    blocks: swap(worksheet.blocks, path, (siblings, i) => {
      if (fix.kind === 'letters') return withLetters(siblings, i, fix.are);
      const now = siblings.with(i, fixed(worksheet, block, fix));
      return fix.kind === 'blanks' ? withBlanks(siblings, now, i) : now;
    }),
  };
}

function fixed(worksheet: Worksheet, block: Block, fix: Exclude<Fix, { kind: 'letters' | 'columns' }>): Block {
  if (fix.kind === 'header-row') {
    if (block.kind !== 'table') throw new TypeError('Only a table has a header row.');
    return { ...block, header: true, names: fix.row ?? block.names };
  }
  if (block.kind === 'table' && fix.kind === 'answer-space' && !fix.lines) return { ...block, answer: fix.lines };
  if (block.kind === 'table') throw new TypeError('Point this fix at a block inside the table.');
  if (fix.kind === 'heading') return { ...block, kind: 'heading', level: fix.level, title: false };
  if (fix.kind === 'answer-space') {
    if (!isSideBySide(block)) return { ...block, answer: fix.lines };
    // Room after the line would be one box more.
    return {
      ...block,
      answer: fix.lines ? undefined : null,
      parts: block.parts.map((part) => (part.type === 'blank' ? { ...part, large: fix.lines === 3 } : part)),
    };
  }

  // From the last one, so the parts before it keep their place.
  if (fix.kind === 'blanks')
    return fix.blanks.reduceRight<Block>((now, [part, text]) => fixed(worksheet, now, { kind: 'reword', part, text }), block);

  const part = block.parts[fix.part];
  if (fix.kind === 'equation')
    return withEquation(block, fix.part, { type: 'math', mathml: safeMathml(fix.mathml), problems: [] }, fix.found, fix.from);
  if (fix.kind === 'reword') {
    if (part?.type !== 'text') throw new TypeError('Only words can be reworded.');
    let n = Math.max(
      0,
      ...Array.from(textBlocks([...worksheet.blocks, block]), (b) => b.block.parts)
        .flat()
        .map((p) => (p.type === 'blank' ? p.n : 0)),
    );
    const [from, to] = wordsAround(block.parts, fix.part);
    const words = reworded(block.parts.slice(from, to) as TextPart[], fix.text, !!part.struck);
    return { ...block, parts: block.parts.toSpliced(from, to - from, ...cutBlanks(words, () => ++n)) };
  }
  if (fix.kind === 'minus' || fix.kind === 'ratio') {
    const [typed, real, name] = fix.kind === 'minus' ? ([/[-–—]/, '−', 'dash'] as const) : ([/:/, '∶', 'colon'] as const); // the sign on the keyboard, and the one that is said
    if (part?.type !== 'text' || !typed.test(part.text[fix.from])) throw new TypeError(`There is no ${name} here.`);
    return {
      ...block,
      parts: block.parts.with(fix.part, {
        ...part,
        text: `${part.text.slice(0, fix.from)}${real}${part.text.slice(fix.from + 1)}`,
      }),
    };
  }
  if (part?.type !== 'image') throw new TypeError('Only a picture can be described.');
  const described =
    fix.kind === 'describe' ? { alt: fix.text.trim(), decorative: false, checked: true as const } : { alt: '', decorative: true };
  return { ...block, parts: block.parts.with(fix.part, { ...part, ...described }) };
}

/** How many things two lists share at the start, and how many of the others at the end. */
export function ends<A, B>(a: ArrayLike<A>, b: ArrayLike<B>, same: (a: A, b: B) => boolean): [front: number, back: number] {
  const most = Math.min(a.length, b.length);
  let [front, back] = [0, 0];
  while (front < most && same(a[front], b[front])) front++;
  while (back < most - front && same(a[a.length - 1 - back], b[b.length - 1 - back])) back++;
  return [front, back];
}

/**
 * Where a line in other words differs from the old one: each stretch of the old line that goes, and the words that come there. A
 * word goes as a whole.
 */
export function changes(was: string, now: string): [from: number, to: number, words: string][] {
  const [a, b] = [was, now].map((text) =>
    Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu), (m) => ({
      word: m[0],
      start: m.index,
      end: m.index + m[0].length,
    })),
  );
  const [front, back] = ends(a, b, (x, y) => x.word === y.word);
  // shortcut: only the first thousand words after the first change are compared, and the rest counts as new. Enough for any line
  // of a worksheet.
  const [old, next] = [a, b].map((words) => words.slice(front, words.length - back).slice(0, 1000));
  /** How many words can stay at most, from these two on. */
  const most = Array.from({ length: old.length + 1 }, () => new Uint16Array(next.length + 1));
  for (let i = old.length; i--;)
    for (let j = next.length; j--;)
      most[i][j] = old[i].word === next[j].word ? most[i + 1][j + 1] + 1 : Math.max(most[i + 1][j], most[i][j + 1]);

  const stay = a.slice(0, front).map((word, i) => [word, b[i]]);
  for (let i = 0, j = 0; i < old.length && j < next.length;) {
    if (old[i].word === next[j].word) stay.push([old[i++], next[j++]]);
    else if (most[i + 1][j] >= most[i][j + 1]) i++;
    else j++;
  }
  stay.push(...a.slice(a.length - back).map((word, i) => [word, b[b.length - back + i]]));
  stay.push([
    { word: '', start: was.length, end: 0 },
    { word: '', start: now.length, end: 0 },
  ]);

  let [from, at] = [0, 0];
  return stay.flatMap(([x, y]): [number, number, string][] => {
    const [gone, come, start] = [was.slice(from, x.start), now.slice(at, y.start), from];
    const [left, right] = ends(gone, come, (one, other) => one === other && !one.trim()); // the spaces next to a word that stays
    [from, at] = [x.end, y.end];
    return gone === come ? [] : [[start + left, x.start - right, come.slice(left, come.length - right)]];
  });
}

/**
 * The words that stay keep their look. New ones get the look that all the words they replace have, or else the words on both
 * sides of them.
 */
function reworded(was: TextPart[], text: string, crossedOut: boolean): TextPart[] {
  const cut = (from: number, to: number): TextPart[] => {
    let at = 0;
    return was.flatMap((part) => {
      const text = part.text.slice(Math.max(0, from - at), Math.max(0, to - at));
      at += part.text.length;
      return text ? [{ ...part, text, ...(crossedOut && { struck: false }) }] : [];
    });
  };
  const out: TextPart[] = [];
  const add = (part: TextPart) => {
    const last = out.at(-1);
    if (last && sameLook(last, part)) last.text += part.text;
    else out.push(part);
  };
  let at = 0;
  for (const [from, to, words] of changes(was.map((part) => part.text).join(''), text)) {
    cut(at, from).forEach(add);
    const old = cut(from, to).filter((part) => part.text.trim());
    const like = old.length ? old : cut(from - 1, to + 1);
    const look = Object.fromEntries(
      Object.entries(like[0]).filter(
        ([key, value]) => key !== 'struck' && like.every((part) => part[key as keyof TextPart] === value),
      ),
    );
    if (words) add({ ...look, type: 'text', text: words });
    at = to;
  }
  cut(at, Infinity).forEach(add);
  return out;
}

function withEquation(block: TextBlock, at: number, equation: Part, found?: string, offset = 0): TextBlock {
  const part = block.parts[at];
  if (!part || part.type === 'blank') throw new TypeError('There is nothing here to turn into an equation.');
  const here = typedMath(block.parts).filter(({ from, to }) => at >= from[0] && at <= to[0]);
  // An equation put in beside it may have taken the "+" that made it math. Then its own words still say where it is.
  const own =
    part.type === 'text' && found && part.text.startsWith(found, offset)
      ? { from: [at, offset] as const, to: [at, offset + found.length] as const }
      : undefined;
  const typed = here.find(({ text, from }) => text === found && from[0] === at && from[1] >= offset) ?? own ?? here[0];
  let parts = block.parts.with(at, equation);
  if (part.type === 'text' && typed) {
    const [first, start] = typed.from;
    const [last, end] = typed.to;
    const cut = (k: number, from: number, to?: number) => {
      const p = block.parts[k];
      return p.type === 'text' && p.text.slice(from, to) ? [{ ...p, text: p.text.slice(from, to) }] : [];
    };
    parts = block.parts.toSpliced(first, last - first + 1, ...cut(first, 0, start), equation, ...cut(last, end));
  }
  const alone = parts.every((p) => p.type === 'math' || (p.type === 'text' && !p.text.trim()));
  const named = block.kind === 'heading' || block.kind === 'list item'; // the other kinds say what is in the line
  return { ...block, parts, kind: named ? block.kind : alone ? 'equation' : 'paragraph' };
}

/**
 * Where each block of a worksheet is in a later copy of the same file, for the blocks that did not change. Their fixes still fit.
 * A line that is there once is known by its words. One that comes back, such as "Use the red line." under every graph, is known
 * by its
 * place between those, and only when it is there as often as before. Words for one graph must never land under another.
 */
export function sameBlocks(was: Block[], now: Block[]): Map<number, number> {
  // Numbers and room to write depend on the lines around a block, and `id`, `checked` and `large` on how it was fixed, so they do
  // not count as a change.
  const text = (block: Block) =>
    JSON.stringify(block, (key, value) =>
      ['n', 'answer', 'space', 'number', 'sub', 'part', 'asks', 'about', 'id', 'checked', 'large'].includes(key)
        ? undefined
        : key === 'list'
          ? value?.level
          : value,
    );
  const [before, after] = [was.map(text), now.map(text)];
  const places = new Map<number, number>();
  const between = (lines: string[], from: number, to: number) =>
    Map.groupBy(
      Array.from(lines.slice(from + 1, to).keys(), (k) => from + 1 + k),
      (i) => lines[i],
    );
  function match([i, at]: number[], [j, to]: number[], most = Infinity) {
    const here = between(after, at, to);
    for (const [line, copies] of between(before, i, j))
      if (copies.length <= most && here.get(line)?.length === copies.length)
        copies.forEach((n, k) => places.set(n, here.get(line)![k]));
  }
  const [top, end] = [
    [-1, -1],
    [was.length, now.length],
  ];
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
