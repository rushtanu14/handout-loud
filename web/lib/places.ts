// Turns what is heard into places on the drawn page: which rectangle is covered with domes, and where each line stands.
import type { Drawing, DrawnLine } from "./draw.ts";
import type { Spot, Stop } from "./line.ts";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What marks a spot. A blank that goes on in the next row of words has a rectangle for each row. */
export interface Strip {
  spot: Spot;
  /** `full`: nothing is said here. `half`: something is said that does not help, so only the foot of the words is covered. `picture`: covered whole. */
  look: "full" | "half" | "picture";
  rects: Rect[];
}

const STRIP = 18;
const SHORT = 36; // a strip that stands beside the words, not on them
const HALF = 9;

/** One rectangle for each row of words. The browser gives one for each piece of them. */
function rowsOf(what: Range | Element): DOMRect[] {
  const range = what instanceof Range ? what : document.createRange();
  if (what instanceof Element) range.selectNodeContents(what);
  const rows: DOMRect[] = [];
  for (const { left, top, right, bottom, width, height } of range.getClientRects()) {
    const last = rows.at(-1);
    if (!width) continue;
    if (last && left < last.right + height && right > last.left - height && Math.min(bottom, last.bottom) - Math.max(top, last.top) > Math.min(height, last.height) / 2) {
      const [x, y] = [Math.min(left, last.left), Math.min(top, last.top)];
      rows[rows.length - 1] = new DOMRect(x, y, Math.max(right, last.right) - x, Math.max(bottom, last.bottom) - y);
    } else rows.push(new DOMRect(left, top, width, height));
  }
  return rows;
}

/** The rows that these letters of a line stand in. A tab is a small box of its own. */
function lettersOf({ words, elements }: DrawnLine, [from, to]: [number, number]): DOMRect[] {
  const range = document.createRange();
  const some = words.filter((word) => word.from < to && word.to > from);
  if (!some.length) return elements.flatMap((element) => (rowsOf(element).length ? rowsOf(element) : element.getBoundingClientRect())); // lines to write on, which have no letters
  const edge = ({ node, from }: DrawnLine["words"][number], at: number, end: boolean) => {
    if (node instanceof Text) range[end ? "setEnd" : "setStart"](node, Math.min(Math.max(at - from, 0), node.length));
    else range[end ? "setEndAfter" : "setStartBefore"](node);
  };
  edge(some[0], from, false);
  edge(some.at(-1)!, to, true);
  return rowsOf(range);
}

/** Where the words of a line start. The browser draws the number of a list by itself, so it is no letter that can be asked for its place. */
function startOf(element: Element, scale: number): number {
  const box = element.getBoundingClientRect();
  const first = rowsOf(element)[0] ?? box;
  if (!/["(]/.test(getComputedStyle(element, "::before").content)) return first.left;
  const { paddingLeft, textIndent } = getComputedStyle(element);
  return Math.min(first.left, box.left + (parseFloat(paddingLeft) + parseFloat(textIndent)) * scale);
}

/** `sheet` is the element that everything is measured from. The drawn page fills it. */
export function measure({ lines, cells, outside, wide }: Drawing, sheet: Element) {
  const zero = sheet.getBoundingClientRect();
  const scale = zero.width / wide;
  const at = (left: number, top: number, width: number, height: number): Rect => ({ left: Math.round(left - zero.left), top: Math.round(top - zero.top), width: Math.round(width), height: Math.round(height) });
  /** How many strips stand beside a line already, so the next one gets a place of its own. */
  const beside = new Map<string, number>();

  /** Beside the start of the words, over the edge of the paper. */
  function margin(line: string, element: Element): Rect {
    const row = rowsOf(element)[0] ?? element.getBoundingClientRect();
    const n = beside.get(line) ?? 0;
    beside.set(line, n + 1);
    return at(startOf(element, scale) - 12 - SHORT, row.top + (row.height - STRIP) / 2 + n * (STRIP + 3), SHORT, STRIP);
  }

  function stripFor(spot: Spot): Strip {
    const { path, problem, part, nth, letters, said } = spot;
    const strip = (rects: Rect[], look: Strip["look"] = said ? "half" : "full"): Strip => ({ spot, look, rects });
    /** Over words, or at their foot. */
    const over = (rows: DOMRect[]) => strip(rows.map(({ left, bottom, width }) => (said ? at(left, bottom - 4, width, HALF) : at(left, bottom - STRIP - 2, width, STRIP + 2))));
    if (!path.length) {
      const words = problem!.found!.replace(/\s/g, "");
      const rows = outside.filter((element) => words.includes(element.textContent.replace(/\s/g, ""))).flatMap(rowsOf);
      return rows.length ? over(rows) : strip([at(zero.left - SHORT / 2, zero.top + STRIP, SHORT, STRIP)]);
    }
    const cell = cells.get(path.join())?.getBoundingClientRect();
    if (cell) return strip([at(cell.left + 2, cell.bottom - HALF - 2, cell.width - 4, HALF)]);
    const line = lines.get(path.join());
    if (!line) return strip([margin(path.join(), cells.get([...path, 0, 0].join())!.closest("table")!)]);
    if (letters) return over(lettersOf(line, letters));
    const last = line.elements.at(-1)!;
    if (part !== undefined) {
      const thing = line.things.get(part)!;
      const blank = nth !== undefined && [...thing.querySelectorAll("mtext")].filter(({ textContent }) => /^_+$/.test(textContent))[nth];
      const { left, top, width, height } = (blank || thing).getBoundingClientRect();
      return thing.localName === "math" ? over([new DOMRect(left, top, width, height)]) : strip([at(left, top, width, height)], "picture");
    }
    if (problem) return strip([margin(path.join(), line.elements[0])]);
    // Room for an answer, which comes after the last word.
    const { right, bottom } = rowsOf(last).at(-1) ?? last.getBoundingClientRect();
    return strip([at(Math.min(right + 6, zero.right - 12), bottom - STRIP - 1, SHORT, STRIP)]);
  }

  /** Where a line stands, for the bar beside the one that is read. It starts where its words start. */
  function stopAt({ line, row }: Stop): Rect {
    const table = cells.get([line, 0, 0].join());
    const elements = row !== undefined ? [cells.get([line, row, 0].join())!.closest("tr")!] : table ? [table.closest("table")!] : lines.get(`${line}`)!.elements;
    const boxes = elements.map((element) => element.getBoundingClientRect());
    const [top, bottom] = [Math.min(...boxes.map((box) => box.top)), Math.max(...boxes.map((box) => box.bottom))];
    const start = table ? boxes[0].left : startOf(elements[0], scale);
    return at(start, top, Math.max(...boxes.map((box) => box.right)) - start, bottom - top);
  }

  return { stripFor, stopAt };
}
