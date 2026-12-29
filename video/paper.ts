import type { Page } from "playwright-core";
import type { Mat } from "../scripts/lamp-stage.ts";

// The sheet of paper on the table: a picture of the page as the app draws it, and the strips of domes that the app lays on it.

/** The paper is this many units wide, which makes a line of print three units high. */
const WIDE = 126;

export interface Paper {
  picture: ImageBitmap;
  wide: number;
  deep: number;
  /** In reading order, with the names the app gives them, such as "red line, Needs color to follow, line 10". */
  mats: [name: string, mat: Mat][];
  /** The middle of the answer that the teacher typed in the dark. */
  answer?: { x: number; z: number };
}

/**
 * Runs in the app. Reads where the strips are, then hides everything that lies on the page, except the boxes and what is in them.
 */
function bare(wide: number) {
  const sheet = document.querySelector("main ol")!.parentElement!;
  sheet.id = "printed";
  const corner = sheet.getBoundingClientRect();
  const unit = wide / corner.width;
  const mats = Array.from(sheet.querySelectorAll("button.strip"), (strip): [string, Mat] => {
    const { left, top, bottom, width, height } = strip.getBoundingClientRect();
    // Words that do not help stand on one row of domes, a blank gets two, and a picture as many as fit.
    const isFoot = strip.classList.contains("foot");
    const deep = isFoot ? 1.5 : height * unit;
    const rows = isFoot ? 1 : strip.classList.contains("whole") ? Math.max(3, Math.round(deep / 4.6)) : 2;
    const z = isFoot ? (bottom - corner.top) * unit - 0.65 : (top - corner.top) * unit;
    return [
      strip.getAttribute("aria-label")!,
      {
        x: (left - corner.left) * unit,
        z,
        wide: width * unit,
        deep,
        rows,
        many: Math.max(1, Math.round((width * unit * rows) / deep / 1.16 - 0.4)),
      },
    ];
  });
  for (const part of sheet.querySelectorAll<HTMLElement>(":scope > ol, :scope > ol *"))
    part.style.visibility = part.matches(".box") ? "visible" : "hidden";
  const typed = sheet.querySelector(".pen")?.getBoundingClientRect();
  return {
    wide,
    deep: corner.height * unit,
    mats,
    answer: typed && {
      x: (typed.left + typed.width / 2 - corner.left) * unit,
      z: (typed.top + typed.height / 2 - corner.top) * unit,
    },
  };
}

/** The app's page as a picture, and what lies on it. For the recorder, with a page that shows the worksheet. */
export async function printed(page: Page) {
  const places = await page.evaluate(bare, WIDE);
  return { picture: await page.locator("#printed").screenshot(), places };
}

/** In the film: where everything is on a sheet. */
export const places = (name: string) =>
  fetch(`/paper/${name}/places`).then((r) => r.json() as Promise<Omit<Paper, "picture">>);

/** In the film: the sheet itself. */
export async function paper(name: string): Promise<Paper> {
  const [picture, rest] = await Promise.all([
    fetch(`/paper/${name}`)
      .then((r) => r.blob())
      .then(createImageBitmap),
    places(name),
  ]);
  return { picture, ...rest };
}
