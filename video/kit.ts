// The few tools every scene uses. A scene is a function of time, so any frame can be drawn on its own.
import { type Camera, deskStage, develop, type Light, type Mat } from "../scripts/lamp-stage.ts";
import type { Paper } from "./paper.ts";
import voice from "./voice/lines.json";
import { stage3d, type Shot } from "./stage3d.ts";

export interface Scene {
  name: string;
  /** Seconds. */
  length: number;
  /** Puts the scene on the stage and returns the function that draws it at a given second. It may wait for the app first. */
  build: (stage: HTMLElement) => Promise<(t: number) => Pointer | void | Promise<Pointer | void>>;
}

/** Where the mouse is on the stage, and whether its button is down. The recorder makes the real mouse follow.
 * `typed` is what has been typed so far with the real keyboard, "\t" for the Tab key, into whatever has the focus. */
export interface Pointer {
  x: number;
  y: number;
  down: boolean;
  typed?: string;
}

export const out = (p: number) => 1 - (1 - p) ** 4;
export const inOut = (p: number) => (p < 0.5 ? 8 * p ** 4 : 1 - (2 - 2 * p) ** 4 / 2);
export const linear = (p: number) => p;
/** 0 before `from`, 1 after `from + length`, eased in between. */
export const ramp = (t: number, from: number, length: number, ease = out) => ease(Math.min(1, Math.max(0, (t - from) / length)));
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/** Moves through a list of [second, values], easing between each pair. */
export function path<T extends Record<string, number>>(
  t: number,
  stops: [at: number, values: T, ease?: (p: number) => number][],
): T {
  const next = stops.findIndex(([at]) => at > t);
  if (next === 0) return stops[0][1];
  if (next === -1) return stops.at(-1)![1];
  const [[from, a], [to, b, ease = inOut]] = [stops[next - 1], stops[next]];
  const p = ease((t - from) / (to - from));
  return Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], p)])) as T;
}

export function html(text: string): HTMLElement {
  const holder = document.createElement("template");
  holder.innerHTML = text.trim();
  return holder.content.firstElementChild as HTMLElement;
}

export function add(parent: Element, text: string): HTMLElement {
  return parent.appendChild(html(text));
}

interface Look {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  s?: number;
  o?: number;
  blur?: number;
}

export function look(el: HTMLElement | SVGElement, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, o, blur }: Look) {
  el.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s})`;
  if (o !== undefined) {
    el.style.opacity = String(o);
    el.style.visibility = o > 0.001 ? "" : "hidden";
  }
  if (blur !== undefined) el.style.filter = blur > 0.05 ? `blur(${blur}px)` : "none";
}

declare global {
  interface Window {
    /** The film's own words, for the subtitles. */
    lines: [from: number, to: number, text: string][];
    /** What the reading voice says, and when, for the sound. */
    cues: Cue[];
    /** The second of the scene being drawn. */
    now: number;
    /** Whether anybody will see this picture. A sheet of stills leaves out the slow ones that it does not keep. */
    seen: boolean;
  }
}
export interface Cue {
  clip: Clip;
  at: number;
  from?: number;
  to?: number;
}
export type Clip = keyof typeof voice;
window.lines = [];
window.cues = [];

/** Words that arrive one after another, stay to be read, and leave together. Low in the picture they bring their own dark. */
export function captions(stage: HTMLElement, lines: [from: number, to: number, text: string][], place = "low") {
  window.lines.push(...lines);
  const dark = place === "low" && lines.length ? add(stage, `<div class="scrim"></div>`) : null;
  const shown = lines.map(([from, to, text]) => {
    const el = add(
      stage,
      `<p class="caption ${place}">${text
        .split(" ")
        .map((w) => `<span>${w}</span>`)
        .join(" ")}</p>`,
    );
    return { from, to, el, words: [...el.children] as HTMLElement[] };
  });
  return (t: number) => {
    if (dark) {
      const now = lines.reduce((sum, [from, to]) => sum + ramp(t, from - 0.35, 0.5, linear) - ramp(t, to - 0.25, 0.5, linear), 0);
      dark.style.opacity = String(Math.min(1, now));
    }
    for (const { from, to, el, words } of shown) {
      const here = t >= from && t < to;
      el.style.visibility = here ? "visible" : "hidden";
      if (!here) continue;
      el.style.opacity = String(1 - ramp(t, to - 0.3, 0.3, linear));
      words.forEach((word, i) => look(word, { y: 22 * (1 - ramp(t, from + i * 0.045, 0.6)), o: ramp(t, from + i * 0.045, 0.5) }));
    }
  };
}

/** A line of the reading voice, or a part of it. Its words come up as they are spoken, and leave at `until`. */
export function heard(
  stage: HTMLElement,
  clip: Clip,
  at: number,
  until: number,
  { from = 0, to = Infinity, place = "middle" } = {},
) {
  const { text, marks, seconds } = voice[clip];
  window.cues.push({ clip, at, from, to: Math.min(to, seconds) });
  const words = text
    .split(" ")
    .map((word, i) => ({ word, at: at + marks[i] - from, said: marks[i] >= from && marks[i] < to }))
    .filter((w) => w.said);
  const el = add(stage, `<p class="heard ${place}">${words.map(({ word }) => `<span>${word}</span>`).join(" ")}</p>`);
  const spans = [...el.children] as HTMLElement[];
  return (t: number) => {
    el.style.visibility = t >= at - 0.05 && t < until ? "visible" : "hidden";
    el.style.opacity = String(1 - ramp(t, until - 0.35, 0.35, linear));
    spans.forEach((span, i) => (span.style.opacity = String(ramp(t, words[i].at - 0.04, 0.12, linear))));
  };
}

/** What a camera sees, with grain that changes 30 times a second, like film. */
function camera<View extends object>(
  stage: HTMLElement,
  open: (canvas: HTMLCanvasElement) => (view: View, frame: number) => void,
) {
  const canvas = add(stage, `<canvas class="fill" width="1920" height="1080"></canvas>`) as HTMLCanvasElement;
  const take = open(canvas);
  let last = "";
  return (t: number, view: (t: number) => View | null) => {
    const frame = Math.floor(t * 30 + 1e-6);
    const now = view(t);
    canvas.style.visibility = now ? "" : "hidden";
    if (!window.seen) return;
    if (now && last !== (last = JSON.stringify([frame, now]))) take(now, frame);
  };
}

/** The edge of a platform at night. */
export const platform = (stage: HTMLElement) =>
  camera<Shot>(stage, (canvas) => {
    const draw = stage3d(canvas);
    return (shot, frame) => draw(shot, frame % 11);
  });

/** Where the camera stands and where on the paper it looks. It is sharp there, unless the view says otherwise. */
export interface View {
  eye: [x: number, y: number, z: number];
  at: [x: number, z: number];
  zoom: number;
  blur: number;
  light: Light;
  mats: Mat[];
}

/** The worksheet on a table, under one lamp. */
export const table = (stage: HTMLElement, sheet: Paper) =>
  camera<View>(stage, (canvas) => {
    const [width, height] = [canvas.width, canvas.height];
    const draw = deskStage(Object.assign(document.createElement("canvas"), { width, height }), sheet);
    const brush = canvas.getContext("2d")!;
    return ({ eye, at: [x, z], zoom, blur, light, mats }, frame) => {
      const [right, up, back] = [eye[0] - x, eye[1], eye[2] - z];
      const far = Math.hypot(right, up, back);
      const degrees = 180 / Math.PI;
      const place: Camera = {
        x,
        z,
        far,
        pitch: Math.asin(up / far) * degrees,
        yaw: Math.atan2(right, back) * degrees,
        zoom,
        shift: [0, 0],
        blur,
        focus: far,
      };
      brush.putImageData(develop(draw(place, light, mats, 1, frame % 11), width, height), 0, 0);
    };
  });

/** Scrolls the app by the film's clock. The browser would use the computer's. */
export function glide(win: Window & typeof globalThis) {
  const moves = new Map<Element, { from: number; to: number; began: number }>();
  const { scrollIntoView, scrollBy } = win.Element.prototype;
  const go = (box: Element, jump: () => void) => {
    const from = box.scrollTop;
    const going = moves.get(box);
    // A second call while it is still moving starts from where the first one ends.
    if (going && window.now < going.began + 0.75) box.scrollTop = going.to;
    const planned = box.scrollTop;
    jump();
    const to = box.scrollTop;
    box.scrollTop = from;
    if (to !== planned || to !== going?.to) moves.set(box, { from, to, began: window.now });
  };
  const page = win.document.scrollingElement!;
  win.Element.prototype.scrollIntoView = function (how) {
    go(page, () => scrollIntoView.call(this, { ...(typeof how === "object" ? how : {}), behavior: "instant" }));
  };
  win.Element.prototype.scrollBy = function (this: Element, how?: ScrollToOptions | number) {
    if (typeof how === "object")
      go(this, () => (scrollBy as (how: ScrollToOptions) => void).call(this, { ...how, behavior: "instant" }));
  };
  return (t: number) => {
    for (const [box, { from, to, began }] of moves)
      if (t < began + 0.75) box.scrollTop = mix(from, to, ramp(t, began, 0.7, inOut));
  };
}

/** Types into a field of the app a letter at a time, the way React notices, and leaves the cursor where the change was. */
export function type(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const old = field.value;
  if (old === text) return;
  const win = field.ownerDocument.defaultView!;
  const kind = field instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement : win.HTMLInputElement;
  Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(field, text);
  field.dispatchEvent(new win.Event("input", { bubbles: true }));
  let same = 0;
  while (same < text.length && text[same] === old[same]) same++;
  const at = same + Math.max(0, text.length - old.length);
  field.setSelectionRange(at, at);
}

/** The real app, in a window on the stage. */
export async function openApp(
  stage: HTMLElement,
  address: string,
  { width, height, className = "window" }: { width: number; height: number; className?: string },
) {
  const el = add(
    stage,
    `<div class="${className}" style="width:${width}px;height:${height}px"><iframe src="${address}" width="${width}" height="${height}"></iframe></div>`,
  );
  const frame = el.querySelector("iframe")!;
  await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  return { el, frame, doc: () => frame.contentDocument!, win: () => frame.contentWindow! };
}

/** The first thing on the page with these words on it. */
export function find(doc: Document, selector: string, words: RegExp): HTMLElement | null {
  return (
    [...doc.querySelectorAll<HTMLElement>(selector)].find(
      (el) => words.test(el.innerText || el.getAttribute("aria-label") || "") && el.getClientRects().length,
    ) ?? null
  );
}

/** The middle of something inside an app window, in stage pixels. Only right while the window is not tilted. */
export function middle(frame: HTMLIFrameElement, el: Element | null, dx = 0.5, dy = 0.5) {
  if (!el) return null;
  const outer = frame.getBoundingClientRect();
  const inner = el.getBoundingClientRect();
  const scale = outer.width / Number(frame.width);
  return { x: outer.left + (inner.left + inner.width * dx) * scale, y: outer.top + (inner.top + inner.height * dy) * scale };
}

export interface Move {
  at: number;
  over?: number;
  to: () => { x: number; y: number } | null;
  click?: boolean;
}

/** A mouse that travels between targets and presses them. Targets are looked up when the mouse sets off. */
export function mouse(stage: HTMLElement, start: { x: number; y: number }, moves: Move[], touch = false) {
  const el = add(
    stage,
    touch
      ? `<div class="touch"></div>`
      : `<svg class="arrow" viewBox="0 0 24 24" width="44" height="44"><path d="M4 2 L4 20 L8.8 15.6 L11.9 22.4 L15 21 L11.9 14.4 L18.4 14.2 Z" fill="#10142b" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  );
  const found = new Map<Move, { x: number; y: number }>();
  return (t: number): Pointer => {
    let at = start;
    let down = false;
    let near = false;
    for (const move of moves) {
      const { over = 0.7 } = move;
      if (t < move.at) break;
      // The target can still be moving with the camera, so keep looking until the press.
      const target = (t < move.at + over + 0.05 ? move.to() : null) ?? found.get(move) ?? at;
      found.set(move, target);
      const p = ramp(t, move.at, over, inOut);
      at = { x: mix(at.x, target.x, p), y: mix(at.y, target.y, p) - Math.sin(p * Math.PI) * 18 };
      if (move.click && t >= move.at + over + 0.08 && t < move.at + over + 0.2) down = true;
      near = t < move.at + over + 0.45;
    }
    el.style.transform = touch
      ? `translate(${at.x - 36}px, ${at.y - 36}px) scale(${down ? 0.8 : 1})`
      : `translate(${at.x - 7}px, ${at.y - 4}px) scale(${down ? 0.86 : 1})`;
    if (touch) el.style.opacity = down ? "0.95" : near ? "0.5" : "0";
    return { ...at, down };
  };
}
