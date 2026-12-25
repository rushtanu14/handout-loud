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
   * the words. `foot`: something is said that does not help, so the words stay and stand on domes. `whole`: a picture or
   * words of which nothing useful is heard, covered until their form is open.
   * `box`: nothing is missing any more, and the student types there.
   */
  look: "over" | "beside" | "foot" | "whole" | "box";
  rects: Rect[];
}

/** How wide the sheet is where there is room. A page as Word makes them has print of about 17 pixels then. */
export const WIDE = 760;
const SHORT = 36; // a strip that stands beside the words, not on them

/** What the browser drew for a node, piece by piece. An equation or a picture is one piece. */
function piecesOf(node: Node): DOMRect[] {
  if (node instanceof Element && node.matches("math, .picture, img, svg")) return [node.getBoundingClientRect()];
  if (node.hasChildNodes()) return [...node.childNodes].flatMap(piecesOf);
  const range = document.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()];
}

/** One rectangle for each row of words. A range gives some of its pieces twice, so each one goes to the row it lies in. */
function rowsOf(what: Range | Element): DOMRect[] {
  const rows: DOMRect[] = [];
  for (const piece of what instanceof Range ? what.getClientRects() : piecesOf(what)) {
    const { left, top, right, bottom, width, height } = piece;
    if (!width) continue;
    const at = rows.findIndex(
      (row) =>
        left < row.right + height &&
        right > row.left - height &&
        Math.min(bottom, row.bottom) - Math.max(top, row.top) > Math.min(height, row.height) / 2,
    );
    if (at < 0) {
      rows.push(piece);
      continue;
    }
    const [x, y] = [Math.min(left, rows[at].left), Math.min(top, rows[at].top)];
    rows[at] = new DOMRect(x, y, Math.max(right, rows[at].right) - x, Math.max(bottom, rows[at].bottom) - y);
  }
  return rows;
}

/** The rows that these letters of a line stand in. A tab is a small box of its own. */
function lettersOf({ words, elements }: DrawnLine, [from, to]: [number, number]): DOMRect[] {
  const range = document.createRange();
  const some = words.filter((word) => word.from < to && word.to > from);
  if (!some.length) {
    const rows = elements.flatMap((element) => (rowsOf(element).length ? rowsOf(element) : element.getBoundingClientRect())); // lines to write on, which have no letters
    const { right, top, height } = rows.at(-1)!;
    return words.length ? [new DOMRect(right + 6, top, SHORT, height)] : rows; // the rest of the paper after "7 × 8 = ____  6 × 9 =" or "1."
  }
  const edge = ({ node, from }: DrawnLine["words"][number], at: number, end: boolean) => {
    if (node instanceof Text) range[end ? "setEnd" : "setStart"](node, Math.min(Math.max(at - from, 0), node.length));
    else range[end ? "setEndAfter" : "setStartBefore"](node);
  };
  edge(some[0], from, false);
  edge(some.at(-1)!, to, true);
  return rowsOf(range);
}

/**
 * Where the words of a line start. The browser draws the number of a list by itself, so it is no letter that can be asked for its
 * place.
 */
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
  // How high a strip is, how wide it is at least, how far the box that takes its place goes over it, and how far a box stays off
  // the lines of its cell. On a smaller sheet they get smaller with the print.
  // A colon is only 4 wide, and the digits beside it stay in sight. A press near a strip opens it too.
  const [STRIP, LEAST, ROOM, CELL] = [18, 7, 1, 3].map((size) => (size * zero.width) / WIDE);
  /** On whole pixels. To the sides it is never less than asked for, or the end of a line to write on would look out. */
  function at(left: number, top: number, width: number, height: number): Rect {
    const from = Math.floor(left - zero.left);
    return {
      left: from,
      top: Math.round(top - zero.top),
      width: Math.ceil(left - zero.left + width) - from,
      height: Math.round(height),
    };
  }
  /** Covers a picture or words completely. */
  const whole = (parts: DOMRect[]): Strip => ({
    look: "whole",
    rects: parts.map(({ left, top, width, height }) => at(left, top - 1, width, height + 2)),
  });
  /** How many strips stand beside a line already, so the next one gets a place of its own. */
  const beside = new Map<string, number>();

  /**
   * Beside the start of the words, over the edge of the paper. It stands at their foot, so the line of its form runs under them,
   * also under a large title.
   */
  function margin(line: string, element: Element): Rect {
    const row = rowsOf(element)[0] ?? element.getBoundingClientRect();
    const n = beside.get(line) ?? 0;
    beside.set(line, n + 1);
    return at(startOf(element, scale) - 12 - SHORT, row.bottom - STRIP - 1 + n * (STRIP + 3), SHORT, STRIP);
  }

  /** What stands nowhere on the drawn page is at the top of its left edge, one under the other. */
  function corner(): Rect {
    const n = beside.get("") ?? 0;
    beside.set("", n + 1);
    return at(zero.left - SHORT / 2, zero.top + STRIP + n * (STRIP + 3), SHORT, STRIP);
  }

  /** `given`: the box for this answer is there now, so it is drawn as a box and not as domes. */
  function stripFor({ path, problem, part, nth, letters, said }: Spot, given = false): Strip {
    const beside = (rect: Rect): Strip => ({ look: given ? "box" : "beside", rects: [rect] });
    const over = (rows: DOMRect[]): Strip => {
      if (!given && said)
        return { look: "foot", rects: rows.map(({ left, top, width, height }) => at(left, top, width, height + 5)) };
      if (!given)
        return {
          look: "over",
          rects: rows.map(({ left, bottom, width, height }) =>
            at(
              left - Math.max(LEAST - width, 0) / 2,
              bottom - Math.min(STRIP, height) - 2,
              Math.max(width, LEAST),
              Math.min(STRIP, height) + 2,
            ),
          ),
        };
      const [left, top, right, bottom] = [
        Math.min(...rows.map((row) => row.left)),
        Math.min(...rows.map((row) => row.bottom)),
        Math.max(...rows.map((row) => row.right)),
        Math.max(...rows.map((row) => row.bottom)),
      ];
      return { look: "box", rects: [at(left, top - STRIP - ROOM, right - left, bottom - top + STRIP + 2 * ROOM)] };
    };
    if (!path.length) {
      const words = problem!.found?.replace(/\s/g, "") ?? "";
      const rows = outside.filter((element) => words.includes(element.textContent.replace(/\s/g, ""))).flatMap(rowsOf);
      return rows.length ? whole(rows) : beside(corner());
    }
    const cell = cells.get(path.join())?.getBoundingClientRect();
    if (cell)
      return {
        look: given ? "box" : "foot",
        rects: [at(cell.left + CELL, cell.top + CELL, cell.width - 2 * CELL, cell.height - 2 * CELL)],
      };
    const line = lines.get(path.join());
    if (!line) return beside(margin(path.join(), cells.get([...path, 0, 0].join())!.closest("tr")!)); // the row that would name the columns
    if (letters) return over(lettersOf(line, letters));
    if (part !== undefined) {
      const thing = line.things.get(part)!;
      const blank =
        nth !== undefined && [...thing.querySelectorAll("mtext")].filter(({ textContent }) => /^_+$/.test(textContent))[nth];
      const place = [(blank || thing).getBoundingClientRect()];
      return thing.localName === "math" ? over(place) : whole(place);
    }
    if (problem && problem.code !== "no-box") return beside(margin(path.join(), line.elements[0]));
    // Room for an answer, which comes after the last word.
    const last = line.elements.at(-1)!;
    // A picture that the words flow around stands beside the next line, so it is not the end of this one.
    const floats = [...last.querySelectorAll('[style*="float"]')].map((picture) => picture.getBoundingClientRect());
    const words = piecesOf(last).filter(
      (one) =>
        one.width &&
        !floats.some(
          (picture) =>
            one.left >= picture.left && one.right <= picture.right && one.top >= picture.top && one.bottom <= picture.bottom,
        ),
    );
    const { right, bottom } = words.at(-1) ?? last.getBoundingClientRect();
    const left = Math.min(right + 6, zero.right - 12);
    const end = last.closest("td")?.getBoundingClientRect().right ?? zero.right - 16;
    return beside(
      given
        ? at(left, bottom - STRIP - 1 - ROOM, Math.min(Math.max(end - 4 - left, SHORT), 4 * SHORT), STRIP + 2 * ROOM)
        : at(left, bottom - STRIP - 1, SHORT, STRIP),
    );
  }

  /** Where a line stands, for the bar beside the one that is read. It starts where its words start, and they end at `end`. */
  function stopAt({ line, row }: Stop): Rect & { end: number } {
    const table = cells.get([line, 0, 0].join());
    const elements =
      row !== undefined
        ? [cells.get([line, row, 0].join())!.closest("tr")!]
        : table
          ? [table.closest("table")!]
          : lines.get(`${line}`)!.elements;
    const boxes = elements.map((element) => element.getBoundingClientRect());
    const [top, bottom] = [Math.min(...boxes.map((box) => box.top)), Math.max(...boxes.map((box) => box.bottom))];
    const start = table ? boxes[0].left : startOf(elements[0], scale);
    const right = Math.max(...boxes.map((box) => box.right));
    const end = table ? right : Math.max(start, ...elements.flatMap(rowsOf).map((words) => words.right));
    return { ...at(start, top, right - start, bottom - top), end: Math.ceil(end - zero.left) };
  }

  return { stripFor, stopAt };
}
