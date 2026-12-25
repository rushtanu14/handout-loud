// The scenes without the app: a question in the dark, the lamp over the paper, what is still missing, the light at the end, and
// the name.
import type { Light, Mat } from "../scripts/lamp-stage.ts";
import { add, captions, heard, inOut, linear, look, path, platform, ramp, type Scene, table } from "./kit.ts";
import { paper } from "./paper.ts";

/** Printed small at the start, where the contest asks for it. VITE_DIVISION="..." gives it when filming. */
const DIVISION: string = import.meta.env.VITE_DIVISION ?? "";
/** Where people can try it, shown at the end once it is online. */
const ADDRESS: string = import.meta.env.VITE_ADDRESS ?? "";

/** A desk lamp takes a moment to catch. */
const catches = (t: number, at: number) =>
  t < at ? 0 : t < at + 0.07 ? 0.45 : t < at + 0.2 ? 0.08 : 0.08 + 0.92 * ramp(t, at + 0.2, 0.7);

/** The white cursor that waits for an answer. */
function cursor(stage: HTMLElement, from: number, to: number) {
  const el = add(stage, `<i class="cursor"></i>`);
  return (t: number) => (el.style.visibility = t >= from && t < to && (t - from) % 1.06 < 0.53 ? "visible" : "hidden");
}

/** The question, as the voice reads it. The sounds need to know when it is over. */
export const ASKED = { graphic: 2.9, question: 4.2, speed: 9.9, silence: 12, page: 15.6 };

export const black: Scene = {
  name: "black",
  length: 18,
  async build(stage) {
    stage.className = "night";
    const small = add(stage, `<p class="division">Handout Loud${DIVISION && `<br>${DIVISION}`}</p>`);
    const middle = captions(
      stage,
      [
        [0.3, 2.4, "Sound on."],
        [12.2, 15.3, "What is your answer?"],
        [ASKED.page, 17.8, "So you hand in an empty page."],
      ],
      "middle",
    );
    const said = [
      heard(stage, "graphic", ASKED.graphic, 4),
      heard(stage, "question", ASKED.question, 9.8),
      heard(stage, "speed", ASKED.speed, 12),
    ];
    const blink = cursor(stage, 12.4, ASKED.page);
    return (t) => {
      small.style.opacity = String(ramp(t, 0.1, 0.4) - ramp(t, 4.9, 0.4));
      middle(t);
      for (const say of said) say(t);
      blink(t);
    };
  },
};

/** One lamp over the paper, as on the start page. It points at a place, and `on` goes from 0 to 1. */
const lampAt = (on: number, x: number, z: number, wide: number): Light => ({
  lamp: [-150, 140, 10],
  tint: [1.84 * on, 1.73 * on, 1.535 * on],
  fill: [0.3 * on, 0.29 * on, 0.285 * on],
  hard: 5,
  table: 0.55,
  pool: [x, z, wide],
});

const NAMES = { speed: /^Blank.*line 11$/, red: /^red line/, right: /^graph on the right/, graph: /^graphic.*line 9$/ };
/** When strips come up out of the paper, and how long each one takes. The sounds use these too. */
export const RISES = { speed: [3.4, 1.1], red: [6.1, 0.8], right: [6.5, 1.3], others: [7.7, 0.7], apart: 0.15 } as const;
/** How many others there are, next to those three and the graph. */
export const OTHERS = 10;
/** From the table to the station. */
export const CUT = 11.6;

export const lamp: Scene = {
  name: "lamp",
  length: 15,
  async build(stage) {
    stage.className = "night";
    const sheet = await paper("before");
    const [speed, red, right, graph] = [NAMES.speed, NAMES.red, NAMES.right, NAMES.graph].map(
      (name) => sheet.mats.find(([said]) => name.test(said))![1],
    );
    const others = sheet.mats.map(([, mat]) => mat).filter((mat) => ![speed, red, right, graph].includes(mat));
    if (others.length !== OTHERS)
      throw new Error(`The sample has ${others.length} other strips now, and the sounds know of ${OTHERS}.`);
    const see = table(stage, sheet);
    const edge = platform(stage);
    add(stage, `<div class="scrim"></div>`);
    const low = captions(stage, [
      [0.9, 3.2, "On paper, it was all there."],
      [7.4, 11.3, "Yellow marks what a blind student would miss."],
      [CUT + 0.3, 14.8, "Stations do this at the edge of a platform."],
    ]);
    const near = { x: speed.x + 5, z: speed.z + 2 };
    const words = { x: right.x + 1, z: right.z };
    return (t) => {
      see(t, (t) => {
        if (t >= CUT || t < 0.35) return null;
        const c = path(t, [
          [0, { ex: near.x - 10, ey: 10, ez: near.z + 21, ax: near.x - 1, az: near.z, zoom: 1.6, blur: 0.3, wide: 42 }],
          [4.8, { ex: near.x - 7, ey: 10, ez: near.z + 20, ax: near.x + 1, az: near.z, zoom: 1.6, blur: 0.3, wide: 42 }, linear],
          [6.2, { ex: words.x - 6, ey: 12, ez: words.z + 22, ax: words.x, az: words.z, zoom: 1.6, blur: 0.28, wide: 46 }],
          [
            7.3,
            { ex: words.x - 3, ey: 12, ez: words.z + 22, ax: words.x + 3, az: words.z, zoom: 1.6, blur: 0.28, wide: 46 },
            linear,
          ],
          [9.8, { ex: 74, ey: 118, ez: 196, ax: 62, az: 84, zoom: 1.62, blur: 0.05, wide: 92 }],
          [12, { ex: 80, ey: 120, ez: 193, ax: 62, az: 83, zoom: 1.62, blur: 0.05, wide: 92 }, linear],
        ]);
        const rising = (mat: Mat, [from, seconds]: readonly [number, number], later = 0) => ({
          ...mat,
          up: ramp(t, from + later, seconds, inOut),
        });
        return {
          eye: [c.ex, c.ey, c.ez],
          at: [c.ax, c.az],
          zoom: c.zoom,
          blur: c.blur,
          light: lampAt(catches(t, 0.35), c.ax, c.az, c.wide),
          mats: [
            graph,
            rising(speed, RISES.speed),
            rising(red, RISES.red),
            rising(right, RISES.right),
            ...others.map((mat, i) => rising(mat, RISES.others, i * RISES.apart)),
          ].filter((mat) => mat.up !== 0),
        };
      });
      edge(t, (t) => {
        const s = t - CUT;
        return s < 0
          ? null
          : {
              eye: [4 + s * 0.55, 1.05, -1.05],
              at: [12, 0, 0.5],
              zoom: 1.5,
              blur: 0.05,
              focus: 5,
              lamp: 0.42,
              train: 44 - s * 15,
            };
      });
      low(t);
    };
  },
};

/** The same paper, and now with a sentence for the picture. */
export const LIT = 0.5;

export const light: Scene = {
  name: "light",
  length: 9,
  async build(stage) {
    stage.className = "night";
    const sheet = await paper("after");
    const { x, z } = sheet.answer!;
    const see = table(stage, sheet);
    add(stage, `<div class="scrim"></div>`);
    const low = captions(stage, [
      [2.4, 5, "That was the graph."],
      [5.4, 8.8, "You read it without seeing it."],
    ]);
    return (t) => {
      see(t, (t) => {
        if (t < LIT) return null;
        const c = path(t, [
          [0, { ex: 92, ey: 88, ez: 158, ax: 84, az: 84, zoom: 1.6, blur: 0.06, wide: 62 }],
          [3.6, { ex: 90, ey: 82, ez: 154, ax: 84, az: 83, zoom: 1.6, blur: 0.06, wide: 62 }, linear],
          [6.2, { ex: x - 8, ey: 13, ez: z + 23, ax: x + 1, az: z + 2.5, zoom: 1.6, blur: 0.22, wide: 46 }],
          [9, { ex: x - 6, ey: 13, ez: z + 22, ax: x + 2, az: z + 2.5, zoom: 1.6, blur: 0.22, wide: 46 }, linear],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez],
          at: [c.ax, c.az],
          zoom: c.zoom,
          blur: c.blur,
          light: lampAt(catches(t, LIT), c.ax, c.az, c.wide),
          mats: [],
        };
      });
      low(t);
    };
  },
};

/** What this film cannot show yet, in the voice of those it is about. */
export const honest: Scene = {
  name: "honest",
  length: 9,
  async build(stage) {
    stage.className = "night";
    if (ADDRESS) add(stage, `<p class="address">${ADDRESS}</p>`);
    return heard(stage, "honest", 0.8, 8.8);
  },
};

/** When the light goes off again. */
export const OFF = 6.3;

export const end: Scene = {
  name: "end",
  length: 9,
  async build(stage) {
    stage.className = "";
    const el = add(
      stage,
      `<div class="title"><p class="name">Handout<i class="strip"></i>Loud</p><p class="line">Hear your Word worksheet before a student does.</p>${ADDRESS && `<p class="address">${ADDRESS}</p>`}<p class="made">Made with Claude Code.</p></div>`,
    );
    const strip = el.querySelector<HTMLElement>(".strip")!;
    const lines = [...el.children].slice(1) as HTMLElement[];
    const night = add(stage, `<div class="fill dark"></div>`);
    const yours = captions(stage, [[OFF + 0.3, 8.9, "Now try one of your own."]], "middle light");
    const blink = cursor(stage, OFF + 0.9, 9);
    return (t) => {
      strip.style.clipPath = `inset(0 ${100 - 100 * ramp(t, 0.2, 0.5, inOut)}% 0 0)`;
      lines.forEach((line, i) => look(line, { y: 24 * (1 - ramp(t, 0.8 + i * 0.4, 0.6)), o: ramp(t, 0.8 + i * 0.4, 0.4) }));
      look(el, { s: 1 + t * 0.004 });
      night.style.visibility = t >= OFF ? "visible" : "hidden";
      yours(t);
      blink(t);
    };
  },
};
