import type { Block, Part } from "../../core/types.ts";

const PICTURE = "\uFFFC";
const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");

const inPart = (part: Part) => (part.type === "text" ? part.text : part.type === "math" ? part.mathml.replace(/<[^>]*>/g, "").replace(/&#?\w+;/g, "") : "");
const inBlock = (block: Block): string =>
  block.kind === "table" ? block.rows.flat(2).map(inBlock).join("") : letters(block.parts.map(inPart).join("")) || (block.parts.some((part) => part.type === "image") ? PICTURE : "");

/** What a drawn paragraph or table is known by: its letters, or that it holds a picture. */
export const mark = (drawn: Element) => letters(drawn.textContent) || (drawn.querySelector("img, svg") ? PICTURE : "");

const LOOK_AHEAD = 30; // far enough for a run of empty lines, near enough that one odd line cannot throw off the rest

/** The drawn paragraph or table each block came from, by their order and their first letters. -1 when there is none. */
export function align(blocks: Block[], marks: string[]): number[] {
  let from = 0;
  return blocks.map((block) => {
    const want = inBlock(block).slice(0, 24);
    if (!want) return -1;
    const at = marks.slice(from, from + LOOK_AHEAD).findIndex((mark) => mark.startsWith(want));
    if (at < 0) return -1;
    from += at + 1;
    return from - 1;
  });
}
