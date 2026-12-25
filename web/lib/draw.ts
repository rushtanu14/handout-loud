// Draws the Word copy as a page and remembers where every line, letter, picture and cell of it came to stand.
import { renderAsync } from "docx-preview";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { attr, flat, kid, kids, tag as nameOf } from "../../core/omml.ts";
import { MATH_BLANK } from "../../core/questions.ts";
import { readDocx, type Trace } from "../../core/read-docx.ts";
import { canShow, flatText } from "../../core/text.ts";
import type { Block, Part, Path, TextBlock, Worksheet } from "../../core/types.ts";
import { writeDocx } from "../../core/write-docx.ts";
import type { Open, Step } from "./desk.ts";
import { WIDE } from "./places.ts";

/** A line of the worksheet on the drawn page. */
export interface DrawnLine {
  /** Its paragraph. A blank of three ruled lines has three. */
  elements: Element[];
  /**
   * Its words, in order: which letters of the line each node holds. Pictures and equations count for no letter, and a blank for
   * all of its own.
   */
  words: { node: Node; from: number; to: number }[];
  /** Its pictures and equations, by the number of their part. */
  things: Map<number, Element>;
}

export interface Drawing {
  /** The page itself. Its styles and those of the app cannot reach each other. */
  page: HTMLElement;
  /** How wide it is, before it is made to fit. */
  wide: number;
  /** By their path in the worksheet, as in "3" or "5,1,0,0" for a line in a table. */
  lines: Map<string, DrawnLine>;
  cells: Map<string, Element>;
  /** Headers, footers and notes. They are on the page, and nobody hears them. */
  outside: Element[];
}

const SIDE = 20; // the margins of a page in Word are mostly air, so they shrink to this and the words get larger
const LOOK = `
  .docx-wrapper { background: none; padding: 0; gap: 28px; align-items: start; }
  .docx-wrapper > section.docx { box-sizing: content-box; margin: 0; padding: 36px ${SIDE}px 44px !important; background: var(--paper); box-shadow: var(--paper-shadow); }
  .docx { hyphens: manual; }
  .docx > header, .docx > footer { margin: 0 !important; min-height: 0 !important; }
  .docx > header { padding-bottom: 14px; }
  .docx > footer { padding-top: 14px; }
  .docx .floating { margin: 6px 0; padding: 4px 10px; border: 1px solid #77766f; }
  .docx .floating td { padding: 1px 7px; border: 1px solid #77766f; }
  .docx .floating td:empty { width: 160px; height: 40px; }
  .docx .floating td:empty:only-child { border: 0; }
  .docx .picture { display: inline-block; overflow: hidden; }
  .docx .picture > img { display: block; }
  .docx .room { display: inline-block; width: var(--room); margin: 0 1em 0 .3em; line-height: normal; }
  .docx .problem { display: inline-block; max-width: 100%; text-indent: 0; }
  .docx .unshown { padding: 14px 18px; border: 1px solid #77766f; }`;

/*
 * How a line is found again: in the copy that gets drawn, a number is written in front of every piece of text, between two
 * signs that no worksheet uses. After drawing, the numbers are taken out again, and what each one stood in front of is known.
 * No letters are ever compared.
 */
const NUMBER = /\uE0F0(\d+)\uE0F1/;
/**
 * A place to answer where the file has no line: after "Teacher:", after the last sum, and between two problems, where
 * docx-preview
 * would draw a tab as one space. A box fits in it, and no row of words ends inside it.
 */
function room() {
  const place = document.createElement("span");
  place.className = "room";
  place.textContent = "\u00A0"; // as high as the words beside it
  return place;
}

/**
 * Makes the room for each box as wide as it can be. Four sums that stand side by side in Word get narrower boxes before the last
 * one goes to the next row. The page has to be in the window for this.
 */
export function fit(lines: Drawing["lines"]) {
  const set = (wide: number) => left.forEach((line) => line.style.setProperty("--room", `${wide}em`));
  let left = [...lines.values()]
    .flatMap(({ elements }) => elements as HTMLElement[])
    .filter((line) => line.querySelector(".room"));
  set(3);
  const least = new Map(left.map((line) => [line, line.offsetHeight]));
  for (const wide of [6, 5, 4, 3]) {
    set(wide);
    left = left.filter((line) => line.offsetHeight > least.get(line)!);
  }
}

/**
 * The file that was drawn last, with a number in the place of every photo, and the address of each photo by its number as
 * docx-preview gives it back. No fix changes a photo, and packing ten of them again after every fix would take a second.
 */
let light: { of: Open["bytes"]; bytes: Open["bytes"]; photos: Map<string, string> } | undefined;

function lighten(of: Open["bytes"]) {
  if (light?.of === of) return light;
  light?.photos.forEach((address) => URL.revokeObjectURL(address));
  const zip = unzipSync(of);
  const photos = new Map<string, string>();
  for (const [n, name] of Object.keys(zip)
    .filter((name) => /\.(?:png|jpe?g|gif|bmp|webp)$/i.test(name))
    .entries()) {
    photos.set(btoa(`${n}`), URL.createObjectURL(new Blob([zip[name]])));
    zip[name] = strToU8(`${n}`);
  }
  // Word's own bullet is a letter that only its font Symbol has, and a Mac draws an empty box for it.
  const lists = zip["word/numbering.xml"];
  if (lists)
    zip["word/numbering.xml"] = strToU8(strFromU8(lists).replace(/(<w:lvlText\b[^>]*w:val=")[\uF000-\uF0FF](?=")/g, "$1•"));
  return (light = { of, bytes: zipSync(zip, { level: 0 }), photos });
}

export async function draw(file: Open["bytes"], steps: Step[], sheet: Worksheet): Promise<Drawing> {
  const { bytes, photos } = lighten(file);
  const trace = {} as Trace;
  const { blocks } = readDocx(writeDocx(bytes, steps).bytes, DOMParser, trace);
  const lines: Drawing["lines"] = new Map();
  const cells: Drawing["cells"] = new Map();
  const found: ((node: Text) => void)[] = [];
  const gaps: (() => void)[] = [];
  const number = (then: (node: Text) => void) => `\uE0F0${found.push(then) - 1}\uE0F1`;

  const make = (name: string, ...inside: (string | Node)[]) => {
    const element = trace.root.ownerDocument.createElementNS(trace.root.namespaceURI, `w:${name}`);
    element.append(...inside);
    return element;
  };
  const run = (text: string) => make("r", make("t", text));
  const first = (p: Element, text: string) => p.insertBefore(run(text), kid(p, "pPr")?.nextSibling ?? p.firstChild);
  const paragraph = (node: Text) => node.parentElement!.closest("p")!;

  // docx-preview takes the color of a run and of a cell only from the place itself. What the reader found out goes there.
  for (const [colors, group, name, value] of [
    [trace.inks, "rPr", "color", "val"],
    [trace.shades, "tcPr", "shd", "fill"],
  ] as const)
    for (const [element, color] of colors) {
      const look = kid(element, group) ?? make(group);
      const own = make(name);
      own.setAttributeNS(trace.root.namespaceURI, `w:${value}`, color);
      kid(look, name)?.remove();
      look.append(own);
      element.prepend(look);
    }

  function numberLine({ parts, list }: TextBlock, path: Path) {
    const line: DrawnLine = { elements: [], words: [], things: new Map() };
    lines.set(path.join(), line);
    const from = trace.lines.get(parts);
    for (const p of trace.ruled.get(parts) ?? (from ? [from.p] : []))
      first(
        p,
        number((node) => {
          const drawn = paragraph(node);
          line.elements.push(drawn);
          // docx-preview counts lists by rules of its own, so each number is the one that is heard.
          const counter = [...drawn.classList].find((name) => /^docx-num-/.test(name));
          if (counter && list?.number !== undefined) drawn.style.counterSet = `${counter} ${list.number - 1}`; // it counts one on before it shows the number
        }),
      );
    let at = 0;
    for (const [element, text] of from?.pieces ?? []) {
      const [from, to] = [at, (at += text.length)];
      const stays = text === "\t" || text === "\n";
      const words = make(
        "t",
        number((node) => line.words.push({ node: stays ? node.nextSibling! : node, from, to })) + (stays ? "" : text),
      );
      element.parentNode![stays ? "insertBefore" : "replaceChild"](words, element);
    }
    const last = parts.at(-1);
    if (from && last?.type === "blank" && last.added) {
      from.p.append(
        run(
          number((node) => {
            const place = room();
            node.replaceWith(place);
            line.words.push({ node: place, from: at, to: at + last.raw.length });
          }),
        ),
      );
    }
    gaps.push(() => widen(line, parts));
    for (const [k, part] of parts.entries()) {
      if (part.type !== "math" && part.type !== "image") continue;
      let { from } = trace.parts.get(part)!;
      const place = number((node) => {
        const next = node.nextSibling as Element | null;
        const drawn = part.type === "image" ? next?.querySelector?.(".picture, svg") : undefined;
        const shown = part.type === "image" && part.src; // some old kinds of pictures only Word can show
        const thing = drawn && shown ? drawn : (write(part) as Element);
        if (!drawn) node.after(thing);
        else if (!shown) next!.replaceWith(thing);
        line.things.set(k, thing);
      });
      if (part.type === "math") {
        // The equations of the worksheet take the place of the drawn ones, which have stray signs in them.
        from.parentNode!.replaceChild(run(place), from);
        continue;
      }
      while (from.parentElement!.localName !== "r") from = from.parentElement!;
      from.parentNode!.insertBefore(make("t", place), from);
    }
  }
  (function numberAll(blocks: Block[], path: Path) {
    for (const [i, block] of blocks.entries()) {
      if (block.kind !== "table") {
        numberLine(block, [...path, i]);
        continue;
      }
      const { rows } = trace.tables.get(block.rows)!;
      for (const [r, row] of block.rows.entries()) {
        const drawn = flat(rows[r]).filter((cell) => nameOf(cell) === "tc");
        for (const [c, inside] of row.entries()) {
          const at = [...path, i, r, c];
          const p = flat(drawn[c]).find((n) => nameOf(n) === "p");
          if (p)
            first(
              p,
              number((node) => cells.set(at.join(), node.parentElement!.closest("td")!)),
            );
          numberAll(inside, at);
        }
      }
    }
  })(blocks, []);

  const every = (name: string) => [...trace.root.getElementsByTagNameNS("*", name)];
  // Where the pages ended when Word had the file open last. The page has other words now.
  for (const end of every("lastRenderedPageBreak")) end.remove();
  // A stretch of pages without a header or footer of its own has those of the one before. docx-preview would draw none.
  every("sectPr").reduce((before, now) => {
    const names = (section: Element) => kids(section).filter((n) => /^(?:header|footer)Reference$/.test(n.localName));
    const own = names(now).map((n) => n.localName + attr(n, "type"));
    now.prepend(
      ...names(before)
        .filter((n) => !own.includes(n.localName + attr(n, "type")))
        .map((n) => n.cloneNode()),
    );
    return now;
  }, trace.root);
  // An equation on a line of its own stands in a frame that would now hold words. Floating boxes are written out below.
  for (const frame of every("oMathPara")) frame.replaceWith(...frame.childNodes);
  for (const box of every("txbxContent")) {
    let top: Element | null = box;
    while (top && top.parentElement?.localName !== "r") top = top.parentElement;
    top?.remove();
  }
  trace.zip[trace.main] = strToU8(new XMLSerializer().serializeToString(trace.root.ownerDocument));

  const page = document.createElement("div");
  const [styles, look, body] = [document.createElement("div"), document.createElement("style"), document.createElement("div")];
  look.textContent = LOOK;
  page.attachShadow({ mode: "open" }).append(styles, look, body);
  await renderAsync(zipSync(trace.zip, { level: 0 }), body, styles, {
    ignoreHeight: true,
    ignoreFonts: true,
    renderAltChunks: false,
    ignoreLastRenderedPageBreak: false,
    useBase64URL: true,
  });

  let wide = 0;
  for (const section of body.querySelectorAll<HTMLElement>("section.docx")) {
    const { style } = section;
    // In points, as the file has them. A file that does not say gets a Letter page. A page on its side gets narrower, so its
    // words stay large enough to read.
    const words = Math.min(
      ((parseFloat(style.width) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) || 468) * 4) / 3,
      WIDE - 2 * SIDE,
    );
    style.width = `${words}px`;
    wide = Math.max(wide, words + 2 * SIDE);
    for (const picture of section.querySelectorAll("img")) frame(picture, words);
    // A table that is too wide gets smaller. Safari, and Chrome for a table in a cell, would not go by a max-width.
    for (const { style } of section.querySelectorAll("table"))
      if (parseFloat(style.width)) style.width = `min(${style.width}, 100%)`;
  }

  const words = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const numbered: [Text, number][] = [];
  while (words.nextNode()) {
    const node = words.currentNode as Text;
    const [all, n] = NUMBER.exec(node.data) ?? [];
    if (all) ((node.data = node.data.replace(all, "")), numbered.push([node, Number(n)]));
  }
  for (const [node, n] of numbered) found[n](node);
  for (const gap of gaps) gap();
  writeOut({ lines, cells }, sheet.blocks, blocks, [], body.querySelector("article") ?? body);
  for (const picture of body.querySelectorAll("img, image")) {
    const from = picture.localName === "img" ? "src" : "href";
    const photo = photos.get(picture.getAttribute(from)?.split(",")[1] ?? "");
    if (photo) picture.setAttribute(from, photo);
  }

  // Headers and footers come back on every page, and are drawn once.
  const outside = new Map(
    [...body.querySelectorAll("section > header, section > footer, section > ol")]
      .reverse()
      .map((element) => [element.textContent.replace(/\s/g, ""), element]),
  );
  outside.delete("");
  for (const element of body.querySelectorAll("section > header, section > footer"))
    if (![...outside.values()].includes(element)) element.remove();

  return { page, wide, lines, cells, outside: [...outside.values()] };
}

/**
 * Gives a picture the place it has in Word. docx-preview cuts a cropped picture around its middle, and lets a turned one lie
 * over its neighbors. A picture that is wider than the page gets smaller.
 */
function frame(picture: HTMLImageElement, words: number) {
  const { width, height, clipPath, transform } = picture.style;
  const [wide, high] = [width, height].map((size) => (parseFloat(size) * 4) / 3);
  if (!wide || !high) return;
  const [top, right, bottom, left] = clipPath.match(/[\d.]+/g)?.map((share) => Number(share) / 100) ?? [0, 1, 1, 0];
  const [whole, tall] = [wide / (right - left), high / (bottom - top)];
  picture.style.cssText = `width:${whole}px;height:${tall}px;margin:${-top * tall}px 0 0 ${-left * whole}px`;
  const [turn = "", angle = "0"] = /rotate\((.*?)deg\)/.exec(transform) ?? [];
  const [sin, cos] = [Math.sin, Math.cos].map((of) => Math.abs(of((Number(angle) * Math.PI) / 180)));
  const place = document.createElement("span");
  place.className = "picture";
  place.style.cssText = `width:${wide}px;height:${high}px;transform:${turn || "none"};margin:${(wide * sin + high * cos - high) / 2}px ${(wide * cos + high * sin - wide) / 2}px;zoom:${Math.min(words / wide, 1)}`;
  picture.replaceWith(place);
  place.append(picture);
}

/** Gives each gap between the problems of a line the room for a box. Tabs with a line under them are a place to write already. */
function widen({ elements, words }: DrawnLine, parts: Part[]) {
  let to = 0;
  for (const part of parts) {
    if (part.type !== "text" && part.type !== "blank") continue;
    const from = to;
    to += (part.type === "text" ? part.text : part.raw).length;
    if (part.type === "text" || part.added || part.raw.trim()) continue;
    // The words on both sides may share a piece of text with it.
    for (const at of [from, to]) {
      const i = words.findIndex((word) => word.from < at && word.to > at);
      if (i < 0) continue;
      const node = words[i].node as Text;
      words.splice(
        i,
        1,
        { ...words[i], to: at },
        { ...words[i], node: node.splitText(Math.min(at - words[i].from, node.length)), from: at },
      );
    }
    const gap = words.filter((word) => word.from >= from && word.to <= to && word.to > word.from);
    if (!gap.length || gap.some(({ node }) => node.parentElement!.closest('[style*="underline"]'))) continue;
    const place = room();
    (gap[0].node as ChildNode).before(place);
    for (const { node } of gap) (node as ChildNode).remove();
    words.splice(words.indexOf(gap[0]), gap.length, { node: place, from, to });
  }
  // A problem and its box stay together, so a row ends between two problems. What floats beside the words would lose its place in
  // there.
  const [line] = elements;
  const places = line?.querySelectorAll(".room") ?? [];
  if (places.length < 2 || line.querySelector('[style*="float"], [style*="absolute"]')) return;
  const rest = document.createRange();
  rest.setStart(line, 0);
  for (const place of places) {
    rest.setEndAfter(place);
    const problem = document.createElement("span");
    problem.className = "problem";
    problem.append(rest.extractContents());
    rest.insertNode(problem);
    rest.setStartAfter(problem);
  }
}

/** One part of a line, for what docx-preview does not draw. */
function write(part: Part): Node {
  if (part.type === "blank") return part.added || !part.raw.trim() ? room() : new Text(part.raw);
  const element = document.createElement(part.type === "image" && canShow(part) ? "img" : "span");
  if (part.type === "math") {
    element.innerHTML = part.mathml.replaceAll(MATH_BLANK, "<mtext>_____</mtext>");
    return element.firstElementChild!;
  }
  if (part.type === "text") {
    element.textContent = part.text;
    element.style.cssText = `${part.bold ? "font-weight:bold;" : ""}${part.italic ? "font-style:italic;" : ""}${part.script ? `vertical-align:${part.script === "sup" ? "super" : "sub"};font-size:smaller` : ""}`;
  } else if (element instanceof HTMLImageElement) {
    element.src = part.src!;
    if (part.inches) element.style.cssText = `width:${part.inches[0]}in;aspect-ratio:${part.inches.join(" / ")}`;
  } else {
    element.textContent = "A picture that only Word can show";
    element.className = "picture unshown";
  }
  return element;
}

/** Writes a line of the worksheet into an element of the page, and remembers where its words are. */
function writeLine(line: DrawnLine, into: Element, parts: Part[], lead = "") {
  Object.assign(line, { elements: [into], words: [], things: new Map() });
  into.replaceChildren(lead);
  let at = 0;
  for (const [k, part] of parts.entries()) {
    const node = write(part);
    into.append(node);
    if (part.type === "math" || part.type === "image") line.things.set(k, node as Element);
    else
      line.words.push({
        node: (part.type === "text" && node.firstChild) || node,
        from: at,
        to: (at += (part.type === "text" ? part.text : part.raw).length),
      });
  }
}

/**
 * Puts what the drawn page does not show where it belongs: floating boxes, and lines with a fix that has no place in the Word
 * copy.
 */
function writeOut(
  { lines, cells }: Pick<Drawing, "lines" | "cells">,
  blocks: Block[],
  drawn: Block[],
  path: Path,
  into: Element,
) {
  let above: Element | undefined;
  /** Boxes that float at the same place share one frame. */
  const float = (name: "p" | "table") => {
    if (above?.className !== "floating") {
      const box = document.createElement("div");
      box.className = "floating";
      if (above) above.after(box);
      else into.prepend(box);
      above = box;
    }
    return above.appendChild(document.createElement(name));
  };
  for (const [i, block] of blocks.entries()) {
    const at = [...path, i];
    if (block.kind !== "table") {
      const line = lines.get(at.join())!;
      const { list, parts } = block;
      if (!line.elements.length) writeLine(line, float("p"), parts, list ? `${list.format === "bullet" ? "•" : list.text} ` : "");
      else {
        above = line.elements.at(-1)!;
        if (flatText(parts) !== flatText((drawn[i] as TextBlock).parts)) writeLine(line, above, parts);
      }
      continue;
    }
    const table = (block.box || !cells.has([...at, 0, 0].join())) && (float("table") as HTMLTableElement); // an empty text box is a table with one cell
    for (const [r, row] of block.rows.entries()) {
      const written = table && table.insertRow();
      for (const [c, inside] of row.entries()) {
        const cell = [...at, r, c];
        if (written) cells.set(cell.join(), written.insertCell());
        const place = cells.get(cell.join());
        if (place) writeOut({ lines, cells }, inside, (drawn[i] as typeof block).rows[r][c], cell, place);
      }
    }
    if (!table) above = cells.get([...at, 0, 0].join())?.closest("table") ?? above;
  }
}
