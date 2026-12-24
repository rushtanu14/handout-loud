import icon from "../public/icon.svg?raw";
import { add, captions, find, glide, heard, inOut, lens, linear, look, middle, mix, mouse, openApp, path, ramp, type Scene, type } from "./kit.ts";
import type { Shot } from "./stage3d.ts";
import { BLANKS, printed } from "./sheet.ts";
import voice from "./voice/lines.json";

/** Printed small at the start, because some contests ask for it. Set it with VITE_DIVISION="..." when filming. */
const DIVISION: string = import.meta.env.VITE_DIVISION ?? "";
/** Where people can try it, shown at the end once it is online. */
const ADDRESS: string = import.meta.env.VITE_ADDRESS ?? "";
const TAGLINE = "Hear your Word worksheet before a student does.";

type Slabs = Shot["slabs"];
const [NAME, DATE, FIRST, SECOND] = BLANKS;
const run = ([x, z, count]: (typeof BLANKS)[number], up: number): NonNullable<Slabs>[number] => [x, z, count, Math.max(0, up)];
/** A desk lamp takes a moment to catch. */
const catches = (t: number, at: number) => (t < at ? 0 : t < at + 0.07 ? 0.45 : t < at + 0.2 ? 0.08 : 0.08 + 0.92 * ramp(t, at + 0.2, 0.7));

function night(stage: HTMLElement) {
  stage.className = "night";
  add(stage, `<div class="scrim"></div>`);
}

// ---- A question, in the dark ----

const dark: Scene = {
  name: "dark",
  length: 15,
  async build(stage) {
    const see = lens(stage, printed());
    night(stage);
    const say = heard(stage, "question", 1.7, 4.4);
    const middle = captions(stage, [[0.25, 1.5, "Sound on."], [4.6, 6.6, "That was a math question."], [6.9, 8.6, "What is your answer?"]], "middle");
    const low = captions(stage, [[9.9, 12.2, "On paper, there are two blanks."], [12.5, 14.9, "Out loud, there is nothing at all."]]);
    const division = DIVISION && add(stage, `<p class="division">${DIVISION}</p>`);
    return (t) => {
      see(t, (t) => {
        const x = mix(0, 13, ramp(t, 8.7, 6.4, linear));
        return { eye: [24 + x, 10, 61], at: [32 + x, 0, 45.2], zoom: 1.6, blur: 0.4, lamp: catches(t, 8.9) };
      });
      say(t);
      middle(t);
      low(t);
      if (division) division.style.opacity = String(ramp(t, 0.2, 0.4) - ramp(t, 4.4, 0.4));
    };
  },
};

// ---- The edge of a platform ----

const platform: Scene = {
  name: "platform",
  length: 9,
  async build(stage) {
    const see = lens(stage);
    night(stage);
    const low = captions(stage, [
      [0.4, 3.1, "At a station, raised yellow domes mark the edge."],
      [3.5, 5.9, "People who cannot see it can feel it."],
      [6.4, 8.8, "What if a worksheet had them too?"],
    ]);
    return (t) => {
      see(t, (now) => {
        const t = now * 4 / 3;
        if (t < 4.5) return { eye: [t * 0.6, 0.82, -0.5], at: [9 + t * 0.6, 0, 0.35], zoom: 1.5, blur: 0.05, focus: 4.4, lamp: 0.5, train: 66 - t * 6 };
        if (t < 8.6) return { eye: [4 + (t - 4.5) * 0.25, 1.15, -1.05], at: [12, 0, 0.5], zoom: 1.5, blur: 0.05, focus: 5, lamp: 0.42, train: 42 - (t - 4.5) * 13 };
        return { eye: [8, mix(38, 25, ramp(t, 8.6, 3.6, inOut)), 0], at: [8, 0, 0], up: [0, 0, -1], zoom: 1.25, blur: 0, lamp: 0.62, train: 30 - (t - 8.6) * 30 };
      });
      low(t);
    };
  },
};

// ---- The domes come up through the paper ----

/** When each run of slabs starts to come up. The sounds use these too. */
export const RISES = [[1.5, FIRST], [4.1, SECOND], [7.2, NAME], [7.6, DATE]] as const;

const rise: Scene = {
  name: "rise",
  length: 12,
  async build(stage) {
    const see = lens(stage, printed());
    night(stage);
    const said = [heard(stage, "question", 0.5, 3, { to: 0.94, place: "low" }), heard(stage, "question", 3.3, 5.9, { from: 0.94, place: "low" })];
    const low = captions(stage, [[6.4, 8.5, "Now you can see the silence."], [8.9, 11.8, "Every yellow strip is a blank the student never hears."]]);
    const cover = add(stage, `<div class="cover"></div>`);
    return (t) => {
      see(t, (t) => {
        const c = path(t, [
          [0, { ex: 17, ey: 9, ez: 61, ax: 25.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }],
          [2.8, { ex: 20, ey: 9, ez: 61, ax: 28.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }, linear],
          [3.9, { ex: 43, ey: 9, ez: 61, ax: 51.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }],
          [5.6, { ex: 45, ey: 9, ez: 61, ax: 53.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }, linear],
          [7.8, { ex: 45, ey: 101, ez: 65, ax: 45, ay: 0, az: 40.5, zoom: 1.5, blur: 0.02 }],
          [12, { ex: 45, ey: 96, ez: 61, ax: 45, ay: 0, az: 39.5, zoom: 1.5, blur: 0.02 }, linear],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez], at: [c.ax, c.ay, c.az], zoom: c.zoom, blur: c.blur, lamp: 1,
          slabs: RISES.map(([at, blank]) => run(blank, (t - at) * (blank[2] > 4 ? 4 : 2))),
        };
      });
      for (const say of said) say(t);
      low(t);
      cover.style.opacity = String(ramp(t, 11.6, 0.4, linear));
    };
  },
};

// ---- The name ----

/** The nine domes of the icon come up one after another. */
function mark(holder: Element) {
  const el = add(holder, icon.replace("<rect", '<rect class="slab"'));
  const domes = [...el.querySelectorAll("circle")].map((circle, i) => ({ circle, order: (i % 9) % 3 + Math.floor((i % 9) / 3) }));
  for (const { circle } of domes) circle.style.transformBox = "fill-box", circle.style.transformOrigin = "center";
  return (t: number) => {
    el.style.opacity = String(ramp(t, 0, 0.25));
    for (const { circle, order } of domes) circle.style.transform = `scale(${ramp(t, 0.15 + order * 0.09, 0.45)})`;
  };
}

const title: Scene = {
  name: "title",
  length: 3,
  async build(stage) {
    const el = add(stage, `<div class="title"><p class="name"><span></span></p><p class="line">${TAGLINE}</p></div>`);
    const [name, line] = el.children as unknown as HTMLElement[];
    const draw = mark(name.firstElementChild!);
    const words = add(name, `<span>Handout Loud</span>`);
    return (t) => {
      draw(t + 0.3); // the mark is there from the first picture on
      look(words, { x: -40 * (1 - ramp(t, 0.3, 0.7)), o: ramp(t, 0.3, 0.4) });
      look(line, { y: 24 * (1 - ramp(t, 0.7, 0.6)), o: ramp(t, 0.7, 0.4) });
      look(el, { s: 1 + t * 0.006 });
    };
  },
};

// ---- The app ----

const until = async <T>(look: () => T | null | undefined | false): Promise<T> => {
  for (let tries = 0; tries < 250; tries++) {
    const got = look();
    if (got) return got;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`This never came: ${look}`);
};

/** The app fills the picture above the words. The camera looks at a point of the page, `s` times as large. */
async function screen(stage: HTMLElement, address: string, width: number, height: number, lines: Parameters<typeof captions>[1]) {
  const view = add(stage, `<div class="view"></div>`);
  add(stage, `<div class="kerb"></div>`);
  const app = await openApp(view, address, { width, height, className: "screen" });
  const words = captions(stage, lines, "kerbside");
  return {
    ...app,
    words,
    camera({ x, y, s }: { x: number; y: number; s: number }) {
      look(app.el, { x: 960 - x * s, y: 448 - y * s, s });
    },
  };
}
type App = Awaited<ReturnType<typeof screen>>;

/** The sample worksheet as a file someone carries over the page. */
async function carried(win: Window & typeof globalThis) {
  const holds = new win.DataTransfer();
  holds.items.add(new win.File([await (await fetch("/sample.docx")).blob()], "Quadratics practice.docx"));
  return (type: "dragover" | "drop") => win.dispatchEvent(new win.DragEvent(type, { dataTransfer: holds, bubbles: true, cancelable: true }));
}

/** Opens the worksheet before the scene begins. */
async function opened(app: App) {
  (await carried(app.win() as Window & typeof globalThis))("drop");
  await until(() => app.doc().querySelector("ol > li"));
  await until(() => [...app.doc().querySelectorAll("[inert]")].some((el) => el.shadowRoot?.querySelector("section.docx")));
}

const DESCRIPTION = "Figure 1. Distance in meters against time in seconds. The steep line reaches 3 meters at 2 seconds.";
const button = (app: App, words: RegExp) => find(app.doc(), "button", words);
const field = (app: App) => app.doc().querySelector<HTMLTextAreaElement>("ol textarea");
const formula = (app: App) => app.doc().querySelector<HTMLElement & { value: string }>("math-field");
function write(app: App, latex: string) {
  const mf = formula(app);
  if (!mf || mf.value === latex) return;
  mf.value = latex;
  mf.dispatchEvent(new Event("input"));
}
const reworded = (text: string, now: string) => text.replace("red line in the graph on the right", now);

/** Fixes all seven spots with the same buttons the teacher uses. */
async function mended(app: App) {
  const press = async (words: RegExp) => (await until(() => button(app, words))).click();
  await press(/spots to fix/);
  await until(() => formula(app)?.value);
  await press(/^Use this equation/);
  await press(/^Next spot/);
  await press(/^Make it a level/);
  await press(/^Next spot/);
  type(await until(() => field(app)), DESCRIPTION);
  await press(/^Use this description/);
  await press(/^Next spot/);
  await until(() => /red line/.test(field(app)?.value ?? ""));
  type(field(app)!, reworded(field(app)!.value, "steep line in Figure 1"));
  await press(/^Use these words/);
  await press(/^Next spot/);
  await until(() => formula(app));
  write(app, "v=\\frac{d}{t}");
  await press(/^Use this equation/);
  await press(/^Next spot/);
  await press(/^Use these column names/);
  await press(/^Finish/);
  await until(() => find(app.doc(), "h2", /page is ready/));
}

const open: Scene = {
  name: "open",
  length: 15,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 700, [
      [0.3, 3.2, "A teacher drops in the Word file they already have."],
      [4.5, 8, "It reads the page aloud, close to how a screen reader would."],
      [8.4, 11, "Yellow domes mark what the student would miss."],
      [11.4, 14.8, "This one has seven spots to fix."],
    ]);
    const carry = await carried(app.win() as Window & typeof globalThis);
    const slide = glide(app.win() as Window & typeof globalThis);
    const file = add(stage, `<div class="file"><i></i>Quadratics practice.docx</div>`);
    const count = () => button(app, /spots to fix/);
    const cursor = mouse(stage, { x: 1660, y: 830 }, [
      { at: 0.3, over: 1.8, to: () => middle(app.frame, find(app.doc(), "p", /^Drop a Word|^Let go/), 1.6, 0.6) },
      { at: 3.4, over: 0.8, to: () => middle(app.frame, button(app, /^Play/)), click: true },
      { at: 4.8, over: 0.9, to: () => ({ x: 1500, y: 700 }) },
      { at: 11.9, over: 0.95, to: () => middle(app.frame, button(app, /^Stop/)), click: true },
      { at: 13.2, over: 0.7, to: () => middle(app.frame, count()) },
    ]);
    let dropped = false;
    return (t) => {
      app.camera(path(t, [
        [0, { x: 646, y: 350, s: 1.28 }],
        [2.6, { x: 646, y: 366, s: 1.33 }, linear],
        [3.5, { x: 646, y: 301, s: 1.487 }],
        [10, { x: 656, y: 304, s: 1.5 }, linear],
        [11.7, { x: 902, y: 206, s: 2.15 }],
        [15, { x: 902, y: 204, s: 2.19 }, linear],
      ]));
      slide(t);
      const at = cursor(t);
      if (t > 1.5 && t < 2.4) carry("dragover");
      if (t >= 2.4 && !dropped) {
        dropped = true;
        carry("drop");
      }
      const falls = ramp(t, 2.4, 0.3);
      look(file, { x: at.x + 14, y: at.y + 20 + 30 * falls, s: 1 - 0.35 * falls, o: 1 - falls, rz: -3 + 3 * ramp(t, 0.3, 1.8) });
      app.words(t);
      return at;
    };
  },
};

/** Every press that mends something, and the one after it that moves on. The sounds use these too. */
export const FIXES: [at: number, over: number, words: RegExp][] = [
  [3, 0.7, /^Use this equation/], [4.6, 0.5, /^Next spot/],
  [6, 0.6, /^Make it a level/], [7.3, 0.5, /^Next spot/],
  [15.6, 0.7, /^Use this description/], [17, 0.5, /^Next spot/],
  [22.6, 0.7, /^Use these words/], [24, 0.5, /^Next spot/],
  [31, 0.7, /^Use this equation/], [35.6, 0.5, /^Next spot/],
  [37.2, 0.6, /^Use these column names/], [38.6, 0.5, /^Finish/],
];
/** When the teacher types, and how long. */
export const TYPING = { description: [8.6, 5], words: [18.7, 2.2], formula: [29.2, 1.5] } as const;
/** The formula is played before and after it is mended. */
export const PLAYS = [25.6, 32.7] as const;

const fix: Scene = {
  name: "fix",
  length: 42,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 602, [
      [0.4, 4.6, "Each spot gets fixed right where it is."],
      [8.6, 14.8, "The teacher describes the graph. The app never makes words up."],
      [18.4, 23.8, "This line only worked by eye. Now it works in words."],
      [25.3, 30.6, "This formula is a picture. The student hears no math at all."],
      [32, 35.6, "Now it says the formula."],
      [39.1, 41.8, "All seven spots are fixed."],
    ]);
    await opened(app);
    const slide = glide(app.win() as Window & typeof globalThis);
    let sentence = "";
    const on = (words: RegExp) => () => middle(app.frame, button(app, words));
    const play = () => middle(app.frame, app.doc().querySelector("ol > li:has(math-field, [data-open]) button") ?? played);
    let played: Element | null = null;
    const cursor = mouse(stage, { x: 1330, y: 90 }, [
      { at: 0.5, over: 0.7, to: on(/spots to fix/), click: true },
      ...[
        ...FIXES.map(([at, over, words]) => ({ at, over, to: on(words), click: true })),
        ...PLAYS.map((at) => ({ at, over: 0.7, to: play, click: true })),
        { at: 39.8, over: 1, to: () => ({ x: 1560, y: 760 }) },
      ].sort((a, b) => a.at - b.at),
    ]);
    return (t) => {
      slide(t);
      app.camera(path(t, [
        [0, { x: 646, y: 301, s: 1.487 }],
        [1.4, { x: 646, y: 301, s: 1.487 }],
        [2.6, { x: 731, y: 331, s: 1.7 }],
        [38.8, { x: 735, y: 331, s: 1.7 }, linear],
        [40.2, { x: 646, y: 301, s: 1.487 }],
      ]));
      const progress = ([from, seconds]: readonly [number, number]) => (t >= from && t < from + seconds + 0.3 ? ramp(t, from, seconds, linear) : undefined);
      const describing = progress(TYPING.description);
      if (describing !== undefined && field(app)) type(field(app)!, DESCRIPTION.slice(0, Math.round(describing * DESCRIPTION.length)));
      const wording = progress(TYPING.words);
      if (wording !== undefined && field(app)) {
        sentence ||= field(app)!.value;
        const now = "steep line in Figure 1";
        type(field(app)!, reworded(sentence, now.slice(0, Math.round(wording * now.length))));
      }
      const solving = progress(TYPING.formula);
      if (solving !== undefined) write(app, ["", "v", "v=", "v=d", "v=\\frac{d}{}", "v=\\frac{d}{t}"][Math.min(5, Math.floor(solving * 6))]);
      if (t > PLAYS[0] - 1 && formula(app)) played = formula(app)!.closest("li")!.querySelector("button");
      app.words(t);
      return cursor(t);
    };
  },
};

/** When the page is switched from before to after. */
export const SWITCH = 3;

const after: Scene = {
  name: "after",
  length: 9,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 602, [[0.3, 3.5, "And the two blanks from the question?"], [4, 8.7, "Each one is now a box with a name."]]);
    await opened(app);
    await mended(app);
    button(app, /^Before/)!.click();
    const line = await until(() => [...app.doc().querySelectorAll("ol > li")].find((li) => /x equals.*or x equals/s.test(li.textContent!)));
    line.scrollIntoView({ block: "center", behavior: "instant" });
    const cursor = mouse(stage, { x: 1100, y: 800 }, [
      { at: SWITCH - 0.88, over: 0.8, to: () => middle(app.frame, button(app, /^After/)), click: true },
      { at: SWITCH + 1, over: 1.2, to: () => ({ x: 520, y: 820 }) },
    ]);
    return (t) => {
      app.camera(path(t, [[0, { x: 760, y: 266, s: 1.7 }], [3.6, { x: 760, y: 266, s: 1.7 }], [6, { x: 900, y: 290, s: 1.98 }], [9, { x: 902, y: 290, s: 2.02 }, linear]]));
      app.words(t);
      return cursor(t);
    };
  },
};

/** When the student's page comes up, when they press Tab, and when they type their name. The sounds use these too. */
export const KEYS = { page: 4.5, tab: [5.7, 8.3, 8.8], typed: [7.1, 7.3, 7.5] };
const STUDENT = "Ana";

const student: Scene = {
  name: "student",
  length: 18,
  async build(stage) {
    const desk = await screen(stage, "/", 1292, 602, []);
    await opened(desk);
    await mended(desk);
    const address = await new Promise<string>((resolve) => {
      desk.win().open = (url) => (resolve(String(url)), null);
      button(desk, /^See it as the student/)!.click();
    });
    const app = await screen(stage, address, 1292, 602, [
      [0.3, 4.2, "The teacher gets the Word file back, with the same fixes."],
      [4.8, 8.4, "The student gets one page, and needs only the keyboard."],
      [9.1, 13, "Each box says which question it belongs to."],
      [13.6, 17.4, "It works offline, and nothing is uploaded."],
    ]);
    const fields = await until(() => {
      const all = [...app.doc().querySelectorAll<HTMLInputElement>("main input, main textarea")];
      return all.length > 3 && all;
    });
    find(desk.doc(), "h2", /page is ready/)!.scrollIntoView({ block: "start", behavior: "instant" });
    const slide = glide(app.win() as Window & typeof globalThis);
    const key = add(stage, `<div class="key">Tab</div>`);
    window.cues.push({ clip: "yourname", at: KEYS.tab[0] + 0.25 }, { clip: "first", at: KEYS.tab[2] + 0.25 });
    const cursor = mouse(stage, { x: 1500, y: 780 }, [{ at: 0.9, over: 0.9, to: () => middle(desk.frame, button(desk, /^Get the Word file/)), click: true }]);
    let focused = -1;
    return (t) => {
      slide(t);
      const page = t >= KEYS.page;
      app.el.parentElement!.style.visibility = page ? "" : "hidden";
      desk.camera(path(t, [[0, { x: 800, y: 290, s: 1.6 }], [4.5, { x: 800, y: 290, s: 1.68 }, linear]]));
      app.camera(path(t, [[KEYS.page, { x: 646, y: 240, s: 1.86 }], [8.6, { x: 646, y: 242, s: 1.9 }, linear], [10.2, { x: 600, y: 302, s: 2.3 }], [13.4, { x: 604, y: 302, s: 2.38 }, linear], [15.2, { x: 646, y: 301, s: 1.7 }], [18, { x: 646, y: 301, s: 1.74 }, linear]]));
      const at = KEYS.tab.filter((tab) => t >= tab).length - 1;
      if (at !== focused && at >= 0) {
        focused = at;
        fields[at].focus({ preventScroll: true });
        fields[at].scrollIntoView({ block: "center" });
      }
      type(fields[0], STUDENT.slice(0, KEYS.typed.filter((typed) => t >= typed).length));
      const down = KEYS.tab.some((tab) => t >= tab - 0.06 && t < tab + 0.12);
      key.style.setProperty("--up", down ? "3px" : "12px");
      look(key, { y: down ? 9 : 0, o: ramp(t, KEYS.page + 0.5, 0.3) - ramp(t, 9.6, 0.3) });
      app.words(t);
      const pointer = cursor(t);
      if (page) stage.querySelector<HTMLElement>(".arrow")!.style.visibility = "hidden";
      return page ? undefined : pointer;
    };
  },
};

// ---- How it reads an equation ----

// Which part of Word's tree and of the equation belongs to each word of the formula, in order.
const PARTS = "x eq frac frac frac num minus b pm pm pm rad rad rad rad b2 b2 minus2 four a c den den two a2".split(" ");
const TREE = [
  ["<m:oMath>", ["x", "eq"]],
  ["  <m:f>", ["frac"]],
  ["    <m:num>", ["num", "minus", "b", "pm"]],
  ["      <m:rad>", ["rad"]],
  ["        <m:sSup>", ["b2"]],
  ["        4ac", ["minus2", "four", "a", "c"]],
  ["    <m:den>", ["den", "two", "a2"]],
] as const;

/** When the first of the 59 squares comes up. */
export const SQUARES = 10.7;

const built: Scene = {
  name: "built",
  length: 21,
  async build(stage) {
    stage.className = "night";
    const first = add(stage, `<div class="fill"></div>`);
    const tree = add(first, `<div class="tree">${TREE.map(([line]) => `<span>${line.replace("<", "&lt;")}</span>`).join("")}</div>`);
    const math = add(first, `<div class="equation"><math display="block">
      <mi data-p="x">x</mi><mo data-p="eq">=</mo>
      <mfrac data-p="frac"><mrow><mo data-p="minus" form="prefix">−</mo><mi data-p="b">b</mi><mo data-p="pm">±</mo>
        <msqrt data-p="rad"><msup data-p="b2"><mi>b</mi><mn>2</mn></msup><mo data-p="minus2">−</mo><mn data-p="four">4</mn><mi data-p="a">a</mi><mi data-p="c">c</mi></msqrt></mrow>
        <mrow><mn data-p="two">2</mn><mi data-p="a2">a</mi></mrow></mfrac></math></div>`);
    const { text, marks, seconds } = voice.formula;
    const words = add(first, `<p class="spoken">${text.split(" ").map((w) => `<span>${w}</span>`).join(" ")}</p>`);
    const at = 0.9;
    window.cues.push({ clip: "formula", at, to: seconds });
    const second = add(stage, `<div class="tests"><ol>${Array.from({ length: 59 }, (_, i) => `<li class="${i > 54 ? "flagged" : ""}"></li>`).join("")}</ol></div>`);
    const last = add(stage, `<div class="tests"><p class="honest">No blind student has tested it yet.<br>That comes next.</p><p>Built with Claude Code.</p></div>`);
    const squares = [...second.querySelectorAll("li")];
    add(stage, `<div class="kerb" style="background:#000"></div>`);
    const says = captions(stage, [
      [0.2, 4.7, "Word keeps every equation as a tree."],
      [5, 10.2, "Handout Loud walks the tree. The open source Speech Rule Engine finds the words."],
      [10.7, 13.4, "When it is not sure, it says so instead of guessing."],
      [13.7, 17.2, "It read 55 of 59 test equations from the texmath project right. It flagged the other four."],
    ], "kerbside");
    const own = [...math.querySelectorAll<HTMLElement>("[data-p]")];
    return (t) => {
      const heardSoFar = marks.filter((m) => t >= at + m).length;
      const now = t < at + seconds ? PARTS[heardSoFar - 1] : undefined;
      [...words.children].forEach((word, i) => ((word as HTMLElement).style.opacity = i < heardSoFar ? "1" : "0.16"));
      for (const part of own) {
        const name = part.dataset.p!;
        const reached = PARTS.slice(0, heardSoFar).includes(name);
        // The frame of a fraction or a root takes its colour first, then its contents one by one.
        part.style.color = name === now ? "var(--yellow)" : reached ? "var(--white)" : "oklch(0.42 0.01 100)";
      }
      TREE.forEach(([, parts], i) => {
        const line = tree.children[i] as HTMLElement;
        const here = (parts as readonly string[]).includes(now ?? "");
        line.style.background = here ? "var(--yellow)" : "none";
        line.style.color = here ? "#000" : "";
      });
      look(first, { o: ramp(t, 0, 0.5) - ramp(t, 10.3, 0.4), s: 1 });
      look(second, { o: ramp(t, 10.6, 0.3) - ramp(t, 17.2, 0.3) });
      squares.forEach((square, i) => look(square, { s: 0.6 + 0.4 * ramp(t, SQUARES + i * 0.022, 0.35), o: ramp(t, SQUARES + i * 0.022, 0.2) }));
      look(last, { o: ramp(t, 17.6, 0.5) });
      says(t);
    };
  },
};

// ---- The same question, answered ----

/** What is heard and typed, and when the lamp comes on. The sounds use these too. */
export const ANSWERS = { first: 0.8, two: 2.7, second: 3.7, three: 5.8, all: 7, lamp: 10.4 };

const close: Scene = {
  name: "close",
  length: 18,
  async build(stage) {
    const see = lens(stage, printed(["2", "3"]));
    night(stage);
    const line = add(stage, `<p class="answer"><span>x</span><span>equals</span><b><i></i><em>2</em></b><span>or</span><span>x</span><span>equals</span><b><i></i><em>3</em></b></p>`);
    const parts = [...line.children] as HTMLElement[];
    const A = ANSWERS;
    const { question, solved } = voice;
    const half = question.marks[2]; // the same words as at the start, now with a box in each hole
    window.cues.push({ clip: "question", at: A.first, to: half - 0.03 }, { clip: "two", at: A.two }, { clip: "question", at: A.second, from: half }, { clip: "three", at: A.three }, { clip: "solved", at: A.all });
    // When each part of the line first appears, and when the last reading reaches it.
    const said = question.marks.map((m) => (m < half ? A.first + m : A.second + m - half));
    const comes = [said[0], said[1], A.first + half, said[2], said[3], said[4], A.second + question.seconds - half];
    const again = solved.marks.map((m) => A.all + m);
    const low = captions(stage, [[11, 13.7, "The same question. Now it can be answered."]]);
    const cover = add(stage, `<div class="cover" style="background:#000;z-index:31"></div>`);
    const end = add(stage, `<div class="title" style="z-index:32"><p class="name"><span></span><span>Handout Loud</span></p><p class="line">${TAGLINE}</p>${ADDRESS && `<p class="address">${ADDRESS}</p>`}</div>`);
    const draw = mark(end.querySelector(".name span")!);
    return (t) => {
      see(t, (t) => {
        const x = mix(0, 9, ramp(t, 10.3, 4, linear));
        return { eye: [31 + x, 19, 66], at: [38 + x, 0, 45], zoom: 1.5, blur: 0.42, lamp: t < 14.6 ? catches(t, A.lamp) : 0 };
      });
      const gone = ramp(t, A.lamp + 0.1, 0.4);
      parts.forEach((part, i) => {
        const lit = t >= again[0] ? (t >= again[i] ? 1 : 0.35) : 1;
        part.style.opacity = String(ramp(t, comes[i] - 0.04, 0.14, linear) * lit * (1 - gone));
        const typed = i === 2 ? A.two : A.three;
        if (part.matches("b")) for (const inner of part.children) (inner as HTMLElement).style.opacity = t >= typed ? "1" : "0";
      });
      low(t);
      cover.style.opacity = String(ramp(t, 13.9, 0.5, linear));
      draw(t - 14.4);
      look(end, { o: ramp(t, 14.4, 0.5), s: 1 + (t - 14.4) * 0.005 });
    };
  },
};

export const scenes: Scene[] = [dark, platform, rise, title, open, fix, after, student, built, close];
