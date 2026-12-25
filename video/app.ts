// What the scenes share that film the real app: it fills the picture, and the film's words get a kerb of their own below it.
import { add, captions, look, openApp } from "./kit.ts";

export const FILE = "Motion practice.docx";
/** The other worksheet, and where the recorder serves it. */
export const QUIZ = { name: "Cells quiz.docx", from: "/quiz.docx" };

/** The sheet and the column next to it, as large as the picture allows, in a window that is 1440 wide. */
export const BOTH = { x: 708, y: 290, s: 1.55 };

/** Waits for something in the app. The film's clock stands still, so this counts messages instead of time. */
export const until = async <T>(ready: () => T | null | undefined | false): Promise<T> => {
  for (let tries = 0; tries < 1_000_000; tries++) {
    const got = ready();
    if (got) return got;
    await new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = resolve;
      port2.postMessage(0);
    });
  }
  throw new Error(`This never came: ${ready}`);
};

/** The camera looks at a point of the page, `s` times as large. */
export async function screen(
  stage: HTMLElement,
  address: string,
  width: number,
  height: number,
  lines: Parameters<typeof captions>[1],
) {
  const view = add(stage, `<div class="view"></div>`);
  add(stage, `<div class="kerb"></div>`);
  const app = await openApp(view, address, { width, height, className: "screen" });
  view.style.background = app.win().getComputedStyle(app.doc().body).backgroundColor; // where the camera looks past its edge
  return {
    ...app,
    words: captions(stage, lines, "kerbside"),
    camera({ x, y, s }: { x: number; y: number; s: number }) {
      look(app.el, { x: 960 - x * s, y: 448 - y * s, s });
    },
  };
}
export type App = Awaited<ReturnType<typeof screen>>;

/** The sample worksheet as a file that someone carries over the page. */
export async function carried(app: App) {
  const win = app.win() as Window & typeof globalThis;
  const holds = new win.DataTransfer();
  holds.items.add(new win.File([await (await fetch("/sample.docx")).blob()], FILE));
  return (type: "dragover" | "drop") =>
    win.dispatchEvent(new win.DragEvent(type, { dataTransfer: holds, bubbles: true, cancelable: true }));
}
