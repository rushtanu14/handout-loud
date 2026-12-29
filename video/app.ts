// What the scenes share that film the real app: it lies on the desk from the first scene, in the light of the same lamp, and the
// camera moves over it. Only the page is real, the desk around it is drawn.
import { deskStage, develop } from "../scripts/lamp-stage.ts";
import { add, captions, openApp } from "./kit.ts";

export const FILE = "Motion practice.docx";
/** The other worksheet, and where the recorder serves it. */
export const QUIZ = { name: "Cells quiz.docx", from: "/quiz.docx" };

/** A point of the page in the middle of the picture, how large the page is, and how far it is turned away from the camera. */
export interface Pose {
  [key: string]: number;
  x: number;
  y: number;
  s: number;
  rx: number;
  ry: number;
  rz: number;
}
/** The page from straight above, except for what is given. */
export const pose = (x: number, y: number, s: number, rx = 0, ry = 0, rz = 0): Pose => ({ x, y, s, rx, ry, rz });

/** The sheet and the column next to it, as large as the picture allows, in a window that is 1440 wide. */
export const BOTH = pose(708, 300, 1.5, 9);
/** The same from further away and from the side, with the desk around it. */
export const DESK = pose(720, 420, 1.12, 38, 0, -11);

/** The middle of the picture, a little higher than half, because the film's words stand below. */
const [ACROSS, DOWN, FAR] = [960, 480, 2600];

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

/** The desk from above, without a sheet on it. */
function wood(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const none = { picture: new ImageData(1, 1), wide: 0.01, deep: 0.01 };
  const draw = deskStage(Object.assign(document.createElement("canvas"), { width, height }), none);
  const light = draw(
    { x: 260, z: 200, far: 420, pitch: 89.9, yaw: 0, zoom: 1.6, shift: [0, 0], blur: 0, focus: 420 },
    { lamp: [260, 400, 200], tint: [2.3, 2.16, 1.92], fill: [0.3, 0.29, 0.285], hard: 5, table: 1 },
    [],
    1,
  );
  canvas.getContext("2d")!.putImageData(develop(light, width, height), 0, 0);
}

/** The grain of film: a tile of noise that lies elsewhere in every picture. It also keeps the dark smooth. */
function grain(stage: HTMLElement) {
  const size = 480;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const tile = new ImageData(size, size);
  let seed = 7;
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < tile.data.length; i += 4) {
    tile.data.fill(chance() < 0.5 ? 0 : 255, i, i + 3);
    tile.data[i + 3] = 15 * chance();
  }
  canvas.getContext("2d")!.putImageData(tile, 0, 0);
  const el = add(stage, `<div class="grain" style="background-image:url(${canvas.toDataURL()})"></div>`);
  return (t: number, on: number) => {
    const frame = Math.floor(t * 30 + 1e-6);
    el.style.opacity = String(on);
    el.style.backgroundPosition = `${(frame * 197) % size}px ${(frame * 311) % size}px`;
  };
}

/** The desk with whatever is put on it, the camera over it, and the film's words. */
export function desk(stage: HTMLElement, lines: Parameters<typeof captions>[1]) {
  stage.className = "night";
  const view = add(
    stage,
    `<div class="view" style="perspective:${FAR}px;perspective-origin:${ACROSS}px ${DOWN}px"><div class="world"><canvas class="wood" width="2400" height="1500"></canvas></div></div>`,
  );
  const world = view.firstElementChild as HTMLElement;
  const table = world.querySelector("canvas")!;
  wood(table);
  const lens = ["far", "near"].map((side) => add(stage, `<div class="lens ${side}"></div>`));
  const light = ["warm", "around"].map((name) => add(stage, `<div class="${name}"></div>`));
  const roll = grain(stage);
  let where = new DOMMatrix();
  return {
    world,
    words: captions(stage, lines),
    /** Where a point of the desk is in the picture. */
    seen(x: number, y: number) {
      const p = where.transformPoint({ x, y });
      const w = 1 - p.z / FAR;
      return { x: ACROSS + (p.x - ACROSS) / w, y: DOWN + (p.y - DOWN) / w };
    },
    /**
     * `on` is how much of the lamp and the desk there is, `at` where its light falls in the picture, `wide` how far it goes,
     * `open` how soon things get out of focus, and `bare` how much of the desk itself is seen.
     */
    camera({ x, y, s, rx, ry, rz }: Pose, { on = 1, at = ACROSS, wide = 1, open = 1, bare = 1 } = {}) {
      const move = `translate(${ACROSS}px, ${DOWN}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s}) translate(${-x}px, ${-y}px)`;
      world.style.transform = move;
      where = new DOMMatrix(move);
      table.style.opacity = String(on * bare);
      roll(window.now, on);
      view.classList.toggle("out", !on);
      // The more the desk is turned away, the sooner it gets out of focus.
      const blur = on * open * (1.5 + 9.5 * Math.min(1, Math.hypot(rx, ry) / 36));
      for (const el of lens) {
        el.style.visibility = blur > 0.3 ? "" : "hidden";
        el.style.setProperty("--blur", `${blur.toFixed(2)}px`);
      }
      for (const el of light) {
        el.style.opacity = String(on);
        el.style.setProperty("--x", `${at}px`);
        el.style.setProperty("--wide", String(wide));
      }
    },
  };
}

/** The real app, on the desk. */
export async function screen(
  stage: HTMLElement,
  address: string,
  width: number,
  height: number,
  lines: Parameters<typeof captions>[1],
) {
  const place = desk(stage, lines);
  const app = await openApp(place.world, address, { width, height, className: "screen" });
  return {
    ...place,
    ...app,
    /** The middle of something in the app, in the picture. */
    middle(el: Element | null, dx = 0.5, dy = 0.5) {
      if (!el) return null;
      const { left, top, width, height } = el.getBoundingClientRect();
      return place.seen(left + width * dx, top + height * dy);
    },
  };
}
export type App = Awaited<ReturnType<typeof screen>>;

/** Catches the files that the app hands over for saving: where they are and what they are called. */
export function saves(app: App) {
  const files: { href: string; name: string }[] = [];
  const link = (app.win() as Window & typeof globalThis).HTMLAnchorElement.prototype;
  link.click = function () {
    files.push({ href: this.href, name: this.download });
  };
  return files;
}

/** The sample worksheet as a file that someone carries over the page. */
export async function carried(app: App) {
  const win = app.win() as Window & typeof globalThis;
  const holds = new win.DataTransfer();
  holds.items.add(new win.File([await (await fetch("/sample.docx")).blob()], FILE));
  return (type: "dragover" | "drop") =>
    win.dispatchEvent(new win.DragEvent(type, { dataTransfer: holds, bubbles: true, cancelable: true }));
}
