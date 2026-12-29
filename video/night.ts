// The scenes without the app: a question in the dark, the lamp over the paper, what is still missing, the light at the end, and
// the name.
import type { Light, Mat } from "../scripts/lamp-stage.ts";
import { add, captions, heard, inOut, linear, look, path, platform, ramp, type Scene, table } from "./kit.ts";
import { type Paper, paper } from "./paper.ts";

/** Among the first words of the film, where a contest may ask for it. VITE_DIVISION="..." gives it when filming. */
const DIVISION: string = import.meta.env.VITE_DIVISION ?? "";
/** Where people can try it, shown at the end once it is online. */
const ADDRESS: string = import.meta.env.VITE_ADDRESS ?? "";

/** A desk lamp takes a moment to catch. */
const catches = (t: number, at: number) =>
  t < at ? 0 : t < at + 0.07 ? 0.45 : t < at + 0.2 ? 0.08 : 0.08 + 0.92 * ramp(t, at + 0.2, 0.7);

/** The white cursor that waits for an answer. */
function cursor(stage: HTMLElement, from: number, to: number) {
  const el = add(stage, `<i class="cursor"></i>`);
  return (t: number) => {
    el.style.visibility = t >= from && t < to && (t - from) % 1.06 < 0.53 ? "visible" : "hidden";
    return el;
  };
}

/** The question, as the voice reads it. The sounds need to know when it is over. */
export const ASKED = { graphic: 2.9, question: 4.2, speed: 9.9, silence: 12, page: 15.6 };

export const black: Scene = {
  name: "black",
  length: 18,
  async build(stage) {
    stage.className = "night";
    const title = add(stage, `<p class="opening"><b>Handout Loud</b>${DIVISION}<i>Sound on.</i></p>`);
    const small = add(stage, `<p class="division">Handout Loud${DIVISION && `, ${DIVISION}`}</p>`);
    window.lines.push([0.1, 2.6, `Handout Loud.${DIVISION && ` ${DIVISION}.`}`]);
    const middle = captions(
      stage,
      [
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
      title.style.opacity = String(ramp(t, 0.05, 0.35, linear) - ramp(t, 2.35, 0.3, linear));
      small.style.opacity = String(ramp(t, 2.9, 0.6, linear) - ramp(t, ASKED.silence - 0.5, 0.5, linear));
      middle(t);
      for (const say of said) say(t);
      blink(t);
    };
  },
};

/** One lamp over the paper, as on the start page. It points at a place, and `on` goes from 0 to 1. */
export const lampAt = (on: number, x: number, z: number, wide: number): Light => ({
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
    const low = captions(stage, [
      [0.9, 3.2, "On paper, it was all there."],
      [7.4, 11.3, "Yellow marks spots a blind student would miss."],
      [CUT + 0.3, 14.8, "Stations do this at the edge of a platform."],
    ]);
    const near = { x: speed.x + speed.wide / 2, z: speed.z + speed.deep / 2 };
    const words = { x: right.x + 1, z: right.z };
    return (t) => {
      see(t, (t) => {
        if (t >= CUT || t < 0.35) return null;
        const c = path(t, [
          // The strip on the graph stays out of the picture until it is its turn. The last picture of the film is framed like this one.
          [0, { ex: near.x - 10.5, ey: 13, ez: near.z + 23, ax: near.x - 3, az: near.z + 3.4, zoom: 1.6, blur: 0.24, wide: 42 }],
          [
            4.8,
            { ex: near.x - 8, ey: 13, ez: near.z + 22, ax: near.x - 1.3, az: near.z + 3.3, zoom: 1.6, blur: 0.24, wide: 42 },
            linear,
          ],
          [6.2, { ex: words.x - 6, ey: 12, ez: words.z + 22, ax: words.x, az: words.z, zoom: 1.6, blur: 0.28, wide: 46 }],
          [
            7.3,
            { ex: words.x - 3, ey: 12, ez: words.z + 22, ax: words.x + 3, az: words.z, zoom: 1.6, blur: 0.28, wide: 46 },
            linear,
          ],
          [9.8, { ex: 74, ey: 124, ez: 214, ax: 62, az: 96, zoom: 1.6, blur: 0.05, wide: 98 }],
          [12, { ex: 80, ey: 126, ez: 211, ax: 62, az: 95, zoom: 1.6, blur: 0.05, wide: 98 }, linear],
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
    const low = captions(stage, [
      [2.4, 5, "That was the graph."],
      [5.4, 8.8, "You read it without seeing it."],
    ]);
    return (t) => {
      see(t, (t) => {
        if (t < LIT) return null;
        const c = path(t, [
          [0, { ex: 92, ey: 88, ez: 164, ax: 84, az: 91, zoom: 1.6, blur: 0.06, wide: 62 }],
          [3.6, { ex: 90, ey: 82, ez: 160, ax: 84, az: 90, zoom: 1.6, blur: 0.06, wide: 62 }, linear],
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

/** When the train that comes at the end of these words is there. The sounds use this too. */
export const COMES = 8.7;

/** What this film cannot show yet, in the voice of those it is about, at the edge that was made for them. */
export const honest: Scene = {
  name: "honest",
  length: 9,
  async build(stage) {
    stage.className = "night";
    const edge = platform(stage);
    const glow = add(stage, `<div class="glow"></div>`);
    const address = add(stage, `<p class="address">${ADDRESS}</p>`);
    const say = heard(stage, "honest", 0.8, 8.4, { place: "high" });
    return (t) => {
      edge(t, (t) => ({
        eye: [3 + t * 0.42, 1.02, -1.5],
        at: [12 + t * 0.42, 1.05, 0.7],
        zoom: 1.35,
        blur: 0.045,
        focus: 5,
        lamp: 0.42 * ramp(t, 0, 0.8, linear),
        train: 11 + (COMES - t) * 9,
      }));
      glow.style.opacity = String(ramp(t, COMES - 0.75, 0.95, (p) => p ** 3));
      look(address, { o: ramp(t, 5.4, 0.5, linear) }); // with "please tell me"
      say(t);
    };
  },
};

/** The name printed on a sheet, with room between its words for a strip that comes up there. */
async function name(): Promise<Paper> {
  const [wide, deep, unit] = [126, 64, 52]; // of paper, and pixels for each
  const canvas = new OffscreenCanvas(wide * unit, deep * unit);
  const brush = canvas.getContext("2d")!;
  brush.fillStyle = "#fff";
  brush.fillRect(0, 0, canvas.width, canvas.height);
  brush.fillStyle = "#1a1914";
  const print = (text: string, weight: number, size: number, spacing: number, x: number, y: number) => {
    brush.font = `${weight} ${size * unit}px "Atkinson Hyperlegible Next Variable"`;
    brush.letterSpacing = `${spacing * size * unit}px`;
    brush.fillText(text, x * unit, y * unit);
    return brush.measureText(text).width / unit;
  };
  await document.fonts.load('700 50px "Atkinson Hyperlegible Next Variable"');
  await document.fonts.load('500 50px "Atkinson Hyperlegible Next Variable"');
  const [size, left, foot, gap] = [13.4, 13, 33, 21.6];
  const first = print("Handout", 700, size, -0.03, left, foot);
  print("Loud", 700, size, -0.03, left + first + gap, foot);
  print("Hear your Word worksheet before a student does.", 500, 4.35, -0.012, left + 0.5, foot + 10.4);
  const mat = { x: left + first + 2.3, z: foot - 9.6, wide: gap - 4.6, deep: 9.8, rows: 3, many: 5 };
  return { picture: await createImageBitmap(canvas), wide, deep, mats: [["name", mat]] };
}

/** When the light goes off again. */
export const OFF = 9.3;

export const end: Scene = {
  name: "end",
  length: 12,
  async build(stage) {
    stage.className = "night";
    const sheet = await name();
    const [[, mat]] = sheet.mats;
    const see = table(stage, sheet);
    const scrim = add(stage, `<div class="scrim"></div>`);
    const made = add(
      stage,
      `<p class="made">${ADDRESS && `<b>${ADDRESS}</b>`}Built with TypeScript and React.<br>Code, design, words, film and music: made with Claude Code.</p>`,
    );
    const yours = captions(stage, [[OFF + 0.3, 11.9, "Now try one of your own."]], "middle");
    const blink = cursor(stage, OFF + 0.9, 12);
    const typed = add(stage, `<p class="typed"></p>`);
    return (t) => {
      see(t, (t) => {
        if (t >= OFF) return null;
        const [x, z] = [mat.x + mat.wide / 2, mat.z + mat.deep / 2];
        const c = path(t, [
          [0, { ex: x - 13, ey: 13, ez: z + 31, ax: x - 1, az: z, blur: 0.3, wide: 46 }],
          [1, { ex: x - 11, ey: 14, ez: z + 32, ax: x, az: z, blur: 0.3, wide: 48 }, linear],
          [2.9, { ex: 58, ey: 96, ez: 128, ax: 62, az: 42, blur: 0.06, wide: 70 }],
          [OFF, { ex: 66, ey: 92, ez: 124, ax: 62, az: 42, blur: 0.06, wide: 70 }, linear],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez],
          at: [c.ax, c.az],
          zoom: 1.6,
          blur: c.blur,
          light: lampAt(1, c.ax, c.az, c.wide),
          mats: [{ ...mat, up: ramp(t, 0.15, 0.9, inOut) }],
        };
      });
      const lit = t < OFF;
      for (const el of [scrim, made]) look(el, { o: lit ? ramp(t, 2.4, 0.6, linear) : 0 });
      yours(t);
      typed.textContent = ADDRESS.slice(0, Math.round(ADDRESS.length * ramp(t, OFF + 1, 0.7, linear)));
      blink(t).style.left = `${84 + typed.offsetWidth}px`;
    };
  },
};
