import type { Locator } from "playwright-core";

// The sheet of paper on the desk: a picture of the page the app draws, and where on it the things are that a blind student would miss.

/** The paper is this many domes wide, so that three of them are as high as a line of print. */
const WIDE = 126;

type Box = [x: number, z: number, wide: number, deep: number];
export interface Paper {
  picture: ImageBitmap;
  width: number;
  depth: number;
  /** In domes, from the corner of the paper. */
  places: Record<"graph" | "red" | "right" | "speed", Box>;
}

/** Runs in the app. Finds the picture, two groups of words and the blank after "Speed:". */
export function places(sheet: Element, wide: number): Paper["places"] {
  const corner = sheet.getBoundingClientRect();
  const domes = wide / corner.width;
  const from = ({ left, top, width, height }: DOMRect): Box => [(left - corner.left) * domes, (top - corner.top) * domes, width * domes, height * domes];
  const texts: Text[] = [];
  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  const words = (find: string) => {
    const text = texts.find((t) => t.data.includes(find))!;
    const range = document.createRange();
    range.setStart(text, text.data.indexOf(find));
    range.setEnd(text, text.data.indexOf(find) + find.length);
    return range.getBoundingClientRect();
  };
  const [speed, unit] = [words("Speed:"), words("m/s")];
  return {
    graph: from(sheet.querySelector("img")!.getBoundingClientRect()),
    red: from(words("red line")),
    right: from(words("graph on the right")),
    speed: from(new DOMRect(speed.right + corner.width / 200, speed.top, unit.left - speed.right - corner.width / 100, speed.height)),
  };
}
/** The app's page as a picture, and the places on it. For the recorder. */
export async function printed(sheet: Locator) {
  return { picture: await sheet.screenshot(), places: await sheet.evaluate(places, WIDE) };
}

/** In the film. */
export async function paper(name: string): Promise<Paper> {
  const [picture, places] = await Promise.all([
    fetch(`/paper/${name}`).then((r) => r.blob()).then(createImageBitmap),
    fetch(`/paper/${name}/places`).then((r) => r.json()),
  ]);
  return { picture, width: WIDE, depth: (WIDE * picture.height) / picture.width, places };
}

/** Yellow slabs over a place: as many as fit, each `high` domes high, and `up` of them risen. */
export function slabs([x, z, wide, deep]: Box, up: number, high = 3): [number, number, number, number, number, number] {
  const rows = Math.max(1, Math.round(deep / high));
  const size = deep / rows / 3;
  return [x, z, Math.max(1, Math.round(wide / size / 3)), Math.max(0, up), rows, size];
}
