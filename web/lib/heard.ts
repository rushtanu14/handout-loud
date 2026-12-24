import type { Boxes } from "../../core/boxes.ts";
import { say, sayBox, sayCell, tableLines } from "../../core/listen.ts";
import { flatText } from "../../core/text.ts";
import type { Block, Part, Problem, TableBlock, TextBlock } from "../../core/types.ts";
import type { Piece } from "./line.ts";

const known = new WeakMap<Block, Map<string, Piece[]>>();

/** With `boxes` it is the student page, where every blank is a named answer box. `problems` are the ones to mark. */
export function pieces(block: Block, problems: Problem[], boxes?: Boxes, name = ""): Piece[] {
  // A fix leaves the other blocks as they were. Giving back the same pieces for them keeps a long worksheet quick.
  if (!known.has(block)) known.set(block, new Map());
  const lines = known.get(block)!;
  const key = JSON.stringify([problems, name, boxes && say(block, { boxes })]);
  if (!lines.has(key)) lines.set(key, block.kind === "table" ? tablePieces(block, problems, boxes, name) : linePieces(block, problems, boxes, name));
  return lines.get(key)!;
}

const MARK = 2;
const blankSlabs = (raw: string) => Math.min(8, Math.max(2, Math.round(raw.replaceAll("\t", "    ").length / 2)));
const NO_BOXES: Boxes = new Map(); // the student page's wording, with the boxes left out because they get pieces of their own

function linePieces(block: TextBlock, problems: Problem[], boxes: Boxes | undefined, name: string): Piece[] {
  const out: Piece[] = [];
  const plain = { ...block, kind: "paragraph", list: null } as const;
  const gap = (key: string, slabs: number, more?: { box?: string; silent?: boolean }) => out.push({ kind: "gap", key: name + key, slabs, ...more });
  const boxesFor = (what: object, key: string, slabs: number) => boxes!.get(what)?.forEach((box, i) => gap(`${key}${i || ""}`, slabs, { box: sayBox(box) }));
  let run: Part[] = [];
  let started = false;
  const flush = () => {
    const text = say({ ...(started ? plain : block), parts: run }, { boxes: boxes && NO_BOXES });
    for (const [i, words] of text.split("\n").entries()) {
      if (i) out.push({ kind: "break" });
      if (words) out.push({ kind: "words", text: words });
    }
    started = true;
    run = [];
  };

  const text = flatText(block.parts);
  const cuts = problems
    .filter((problem) => problem.found)
    .map(({ code, found = "" }) => ({ code, end: text.indexOf(found) + found.length + /^[.,;:?!)\]"”’]*/.exec(text.slice(text.indexOf(found) + found.length))![0].length }))
    .sort((a, b) => a.end - b.end);

  if (problems.some(({ code }) => code === "fake-heading" || code === "text-box")) gap("start", MARK);
  let at = 0;
  for (const [i, part] of block.parts.entries()) {
    if (part.type === "text") {
      let from = 0;
      for (const { code, end } of cuts.filter((cut) => cut.end > at && cut.end <= at + part.text.length)) {
        run.push({ ...part, text: part.text.slice(from, end - at) });
        from = end - at;
        flush();
        gap(code, MARK);
      }
      if (from < part.text.length) run.push({ ...part, text: part.text.slice(from) });
      at += part.text.length;
      continue;
    }
    at += 1;
    if (part.type === "blank") {
      const silent = !say({ ...plain, parts: [part] }); // a drawn square is not
      if (!boxes && !silent) run.push(part);
      flush();
      if (boxes) boxesFor(part, `blank-${part.n}`, blankSlabs(part.raw));
      else gap(`blank-${part.n}`, blankSlabs(part.raw), { silent });
      continue;
    }
    run.push(part);
    if (boxes?.has(part) || problems.some((problem) => problem.part === i)) flush();
    if (boxes) boxesFor(part, `part-${i}-box`, 3);
    if (problems.some((problem) => problem.part === i)) gap(`part-${i}`, MARK);
  }
  if (run.length || !started) flush();
  if (boxes) boxesFor(block, "answer", 6);
  else if (block.answer) gap("answer", 6, { silent: true });
  return out;
}

function tablePieces(table: TableBlock, problems: Problem[], boxes: Boxes | undefined, name: string): Piece[] {
  const out: Piece[] = [];
  let text = "";
  const flush = () => {
    const words = text.replace(/\s+/g, " ").replace(/ ([.,;:?!])/g, "$1").trim();
    if (words) out.push({ kind: "words", text: words });
    text = "";
  };
  for (const [i, line] of tableLines(table, { boxes }).entries()) {
    if (i) out.push({ kind: "break" });
    for (const [k, { before, cell }] of line.entries()) {
      text += `${k ? ", " : ""}${before}`;
      if (!cell) continue;
      const [r, c] = cell;
      const blocks = table.rows[r][c];
      const inside = blocks.flatMap((block, b) => pieces(block, problems.filter(({ at }) => at?.length && at.slice(-3).join() === [r, c, b].join()), boxes, `${name}${r}.${c}.${b}.`));
      if (boxes?.has(blocks)) inside.push({ kind: "gap", key: `${name}${r}.${c}`, slabs: 3, box: sayCell(table, cell, { boxes }) });
      else if (!inside.length) text += sayCell(table, cell);
      for (const piece of inside) {
        if (piece.kind === "words") text += ` ${piece.text}`;
        else {
          flush();
          out.push(piece);
        }
      }
    }
    flush();
    if (i === 0 && problems.some(({ code, at }) => code.startsWith("table-") && !at)) out.push({ kind: "gap", key: `${name}table`, slabs: MARK });
  }
  return out;
}
