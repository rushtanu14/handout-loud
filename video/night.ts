// The scenes without the app: a question in the dark, the lamp over the paper, the light at the end, and the name.
import icon from "../public/icon.svg?raw";
import { add, captions, heard, lens, linear, look, path, ramp, type Scene } from "./kit.ts";
import { paper, slabs, type Paper } from "./paper.ts";
import type { Shot } from "./stage3d.ts";

/** Small at the start, because some contests ask for it. Set it with VITE_DIVISION="..." when filming. */
const DIVISION: string = import.meta.env.VITE_DIVISION ?? "";
/** Where people can try it, shown at the end once it is online. */
const ADDRESS: string = import.meta.env.VITE_ADDRESS ?? "";

/** A desk lamp takes a moment to catch. */
const catches = (t: number, at: number) => (t < at ? 0 : t < at + 0.07 ? 0.45 : t < at + 0.2 ? 0.08 : 0.08 + 0.92 * ramp(t, at + 0.2, 0.7));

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
    const middle = captions(stage, [[0.3, 2.4, "Sound on."], [12.2, 15.3, "What is your answer?"], [ASKED.page, 17.8, "So you hand in an empty page."]], "middle");
    const said = [heard(stage, "graphic", ASKED.graphic, 4), heard(stage, "question", ASKED.question, 9.8), heard(stage, "speed", ASKED.speed, 12)];
    const blink = cursor(stage, 12.4, ASKED.page);
    return (t) => {
      small.style.opacity = String(ramp(t, 0.1, 0.4) - ramp(t, 2.5, 0.4));
      middle(t);
      for (const say of said) say(t);
      blink(t);
    };
  },
};

/** When each run of slabs starts to come up, and how many a second. The sounds use these too. */
export const RISES = [["speed", 3.5, 3], ["red", 6.3, 7], ["right", 6.7, 14]] as const;
/** From the desk to the station. */
export const CUT = 11.6;
/** The words are something the voice does say, so only half a line of slabs lies along them. */
const HALF = 1.5;
const under = ([x, z, wide, deep]: Paper["places"]["red"]): Paper["places"]["red"] => [x, z + deep - HALF * 0.55, wide, HALF];

export const lamp: Scene = {
  name: "lamp",
  length: 15,
  async build(stage) {
    stage.className = "night";
    const sheet = await paper("before");
    const { graph, red, right, speed } = sheet.places;
    const see = lens(stage, sheet);
    const platform = add(stage, `<div class="fill"></div>`);
    const edge = lens(platform);
    add(stage, `<div class="scrim"></div>`);
    const low = captions(stage, [
      [0.9, 3.2, "On paper, it was all there."],
      [7.4, 11.3, "Yellow marks what a blind student would miss."],
      [CUT + 0.3, 14.8, "Stations do this at the edge of a platform."],
    ]);
    return (t) => {
      platform.style.visibility = t < CUT ? "hidden" : "visible";
      if (t < CUT) see(t, (t) => {
        const c = path(t, [
          [0, { ex: 14, ey: 9, ez: 139, ax: 24, ay: 0, az: 119, zoom: 1.6, blur: 0.36 }],
          [4.6, { ex: 17, ey: 9, ez: 138, ax: 26, ay: 0, az: 118.5, zoom: 1.6, blur: 0.36 }, linear],
          [6.2, { ex: 33, ey: 10, ez: 137, ax: 39, ay: 0, az: 117, zoom: 1.6, blur: 0.34 }],
          [7.2, { ex: 36, ey: 10, ez: 137, ax: 42, ay: 0, az: 117, zoom: 1.6, blur: 0.34 }, linear],
          [9.6, { ex: 56, ey: 66, ez: 168, ax: 63, ay: 0, az: 108, zoom: 1.5, blur: 0.04 }],
          [12, { ex: 59.5, ey: 69, ez: 166, ax: 64, ay: 0, az: 107, zoom: 1.5, blur: 0.04 }, linear],
        ]);
        const up = (name: (typeof RISES)[number][0]) => {
          const [, at, pace] = RISES.find(([n]) => n === name)!;
          return (t - at) * pace;
        };
        return {
          eye: [c.ex, c.ey, c.ez], at: [c.ax, c.ay, c.az], zoom: c.zoom, blur: c.blur, lamp: catches(t, 0.35),
          slabs: [slabs(graph, 99, 9), slabs(speed, up("speed")), slabs(under(red), up("red"), HALF), slabs(under(right), up("right"), HALF)],
        };
      });
      else edge(t, (t) => {
        const s = t - CUT;
        return { eye: [4 + s * 0.55, 1.05, -1.05], at: [12, 0, 0.5], zoom: 1.5, blur: 0.05, focus: 5, lamp: 0.42, train: 44 - s * 15 } satisfies Shot;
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
    const see = lens(stage, await paper("after"));
    add(stage, `<div class="scrim"></div>`);
    const low = captions(stage, [[2.4, 5, "That was the graph."], [5.4, 8.8, "You read it without seeing it."]]);
    return (t) => {
      see(t, (t) => {
        const c = path(t, [
          [0, { ex: 80, ey: 72, ez: 152, ax: 84, ay: 0, az: 99, zoom: 1.6, blur: 0.06 }],
          [3.6, { ex: 82, ey: 67, ez: 149, ax: 84, ay: 0, az: 98, zoom: 1.6, blur: 0.06 }, linear],
          [6.2, { ex: 17, ey: 13, ez: 139, ax: 22, ay: 0, az: 119, zoom: 1.6, blur: 0.25 }],
          [9, { ex: 19, ey: 13, ez: 138.5, ax: 24, ay: 0, az: 119, zoom: 1.6, blur: 0.25 }, linear],
        ]);
        return { eye: [c.ex, c.ey, c.ez], at: [c.ax, c.ay, c.az], zoom: c.zoom, blur: c.blur, lamp: catches(t, LIT) };
      });
      low(t);
    };
  },
};

// ---- The name ----

/** The domes of the mark come up one after another. */
function mark(holder: Element) {
  const el = add(holder, icon);
  const domes = [...el.querySelectorAll("circle")].map((circle) => ({ circle, order: (Number(circle.getAttribute("cx")) + Number(circle.getAttribute("cy"))) / 12 }));
  for (const { circle } of domes) circle.style.transformBox = "fill-box", circle.style.transformOrigin = "center";
  return (t: number) => {
    el.style.opacity = String(ramp(t, 0, 0.25));
    for (const { circle, order } of domes) circle.style.transform = `scale(${ramp(t, 0.15 + order * 0.09, 0.45)})`;
  };
}

/** When the light goes off again. */
export const OFF = 6.3;

export const end: Scene = {
  name: "end",
  length: 9,
  async build(stage) {
    stage.className = "";
    const el = add(stage, `<div class="title"><p class="name"><span></span></p><p class="line">Hear your Word worksheet before a student does.</p>${ADDRESS && `<p class="address">${ADDRESS}</p>`}</div>`);
    const [name, line, address] = el.children as unknown as (HTMLElement | undefined)[];
    const draw = mark(name!.firstElementChild!);
    const words = add(name!, `<span>Handout Loud</span>`);
    const night = add(stage, `<div class="fill dark"></div>`);
    const yours = captions(stage, [[OFF + 0.3, 8.9, "Question 1 is yours."]], "middle light");
    const blink = cursor(stage, OFF + 0.9, 9);
    return (t) => {
      draw(t + 0.3); // the mark is there from the first picture on
      look(words, { x: -40 * (1 - ramp(t, 0.3, 0.7)), o: ramp(t, 0.3, 0.4) });
      look(line!, { y: 24 * (1 - ramp(t, 0.8, 0.6)), o: ramp(t, 0.8, 0.4) });
      if (address) look(address, { y: 24 * (1 - ramp(t, 1.3, 0.6)), o: ramp(t, 1.3, 0.4) });
      look(el, { s: 1 + t * 0.004 });
      night.style.visibility = t >= OFF ? "visible" : "hidden";
      yours(t);
      blink(t);
    };
  },
};
