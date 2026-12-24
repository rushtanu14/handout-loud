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
  /**
   * `over`: nothing is said for what stands there, and it is covered. `beside`: nothing stands there, so the strip is next to
   * the words. `foot`: something is said that does not help, so the words stay and stand on domes. `picture`: covered whole.
   * `box`: nothing is missing any more, and the student types there.
   */
  look: "over" | "beside" | "foot" | "picture" | "box";
  rects: Rect[];
}

const STRIP = 18;
const SHORT = 36; // a strip that stands beside the words, not on them
const ROOM = 3; // a box is a little higher than the strip it takes the place of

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

  /** `given`: the box for this answer is there now, so it is drawn as a box and not as domes. */
  function stripFor({ path, problem, part, nth, letters, said }: Spot, given: boolean): Strip {
    const beside = (rect: Rect): Strip => ({ look: given ? "box" : "beside", rects: [rect] });
    const over = (rows: DOMRect[]): Strip => {
      if (!given) return { look: said ? "foot" : "over", rects: rows.map(({ left, top, bottom, width, height }) => (said ? at(left, top, width, height + 5) : at(left, bottom - STRIP - 2, width, STRIP + 2))) };
      const [left, top, right, bottom] = [Math.min(...rows.map((row) => row.left)), Math.min(...rows.map((row) => row.bottom)), Math.max(...rows.map((row) => row.right)), Math.max(...rows.map((row) => row.bottom))];
      return { look: "box", rects: [at(left, top - STRIP - ROOM, right - left, bottom - top + STRIP + 2 * ROOM)] };
    };
    if (!path.length) {
      const words = problem!.found!.replace(/\s/g, "");
      const rows = outside.filter((element) => words.includes(element.textContent.replace(/\s/g, ""))).flatMap(rowsOf);
      return rows.length ? over(rows) : beside(at(zero.left - SHORT / 2, zero.top + STRIP, SHORT, STRIP));
    }
    const cell = cells.get(path.join())?.getBoundingClientRect();
    if (cell) return { look: given ? "box" : "foot", rects: [at(cell.left + ROOM, cell.top + ROOM, cell.width - 2 * ROOM, cell.height - 2 * ROOM)] };
    const line = lines.get(path.join());
    if (!line) return beside(margin(path.join(), cells.get([...path, 0, 0].join())!.closest("tr")!)); // the row that would name the columns
    if (letters) return over(lettersOf(line, letters));
    if (part !== undefined) {
      const thing = line.things.get(part)!;
      const blank = nth !== undefined && [...thing.querySelectorAll("mtext")].filter(({ textContent }) => /^_+$/.test(textContent))[nth];
      const { left, top, width, height } = (blank || thing).getBoundingClientRect();
      return thing.localName === "math" ? over([new DOMRect(left, top, width, height)]) : { look: "picture", rects: [at(left, top, width, height)] };
    }
    if (problem) return beside(margin(path.join(), line.elements[0]));
    // Room for an answer, which comes after the last word.
    const last = line.elements.at(-1)!;
    const { right, bottom } = rowsOf(last).at(-1) ?? last.getBoundingClientRect();
    const left = Math.min(right + 6, zero.right - 12);
    return beside(given ? at(left, bottom - STRIP - 1 - ROOM, Math.min(Math.max(zero.right - 20 - left, SHORT), 4 * SHORT), STRIP + 2 * ROOM) : at(left, bottom - STRIP - 1, SHORT, STRIP));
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
