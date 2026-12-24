import icon from "../public/icon.svg?raw";
import { add, captions, type Clip, find, glide, heard, inOut, lens, linear, look, middle, mix, mouse, openApp, path, ramp, type Scene, type } from "./kit.ts";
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
  length: 21,
  async build(stage) {
    const see = lens(stage, printed());
    night(stage);
    const said = [heard(stage, "question", 1.7, 4.5), heard(stage, "question", 7.5, 10.1)];
    const middle = captions(stage, [[0.25, 1.4, "Sound on."], [4.8, 7.2, "That was a math question."], [10.4, 12.5, "What is your answer?"]], "middle");
    const low = captions(stage, [[14, 17.1, "On paper, there are two blanks."], [17.5, 20.8, "Out loud, there is nothing at all."]]);
    const division = DIVISION && add(stage, `<p class="small-print">${DIVISION}</p>`);
    return (t) => {
      see(t, (t) => {
        const x = mix(0, 17, ramp(t, 12.6, 9.4, linear));
        return { eye: [24 + x, 10, 61], at: [32 + x, 0, 45.2], zoom: 1.6, blur: 0.4, lamp: catches(t, 12.8) };
      });
      for (const say of said) say(t);
      middle(t);
      low(t);
      if (division) division.style.opacity = String(ramp(t, 4.8, 0.6) - ramp(t, 9, 0.5));
    };
  },
};

// ---- The edge of a platform ----

const platform: Scene = {
  name: "platform",
  length: 12,
  async build(stage) {
    const see = lens(stage);
    night(stage);
    const low = captions(stage, [
      [0.5, 4.2, "At a station, raised yellow domes mark the edge."],
      [4.8, 8.2, "People who cannot see it can feel it."],
      [8.9, 11.7, "What if a worksheet had them too?"],
    ]);
    return (t) => {
      see(t, (t) => {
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
export const RISES = [[2, FIRST], [6.3, SECOND], [11, NAME], [11.5, DATE]] as const;

const rise: Scene = {
  name: "rise",
  length: 18,
  async build(stage) {
    const see = lens(stage, printed());
    night(stage);
    const said = [heard(stage, "question", 1, 4.4, { to: 0.94, place: "low" }), heard(stage, "question", 5, 8.4, { from: 0.94, place: "low" })];
    const low = captions(stage, [[8.8, 11.6, "Now you can see the silence."], [12.2, 17.2, "Every yellow spot is a place where a student would hear nothing."]]);
    const cover = add(stage, `<div class="cover"></div>`);
    return (t) => {
      see(t, (t) => {
        const c = path(t, [
          [0, { ex: 17, ey: 9, ez: 61, ax: 25.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }],
          [4.2, { ex: 20, ey: 9, ez: 61, ax: 28.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }, linear],
          [6.2, { ex: 43, ey: 9, ez: 61, ax: 51.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }],
          [8.3, { ex: 45, ey: 9, ez: 61, ax: 53.5, ay: 0, az: 45.8, zoom: 1.6, blur: 0.36 }, linear],
          [11.6, { ex: 45, ey: 101, ez: 65, ax: 45, ay: 0, az: 40.5, zoom: 1.5, blur: 0.02 }],
          [18, { ex: 45, ey: 95, ez: 61, ax: 45, ay: 0, az: 39.5, zoom: 1.5, blur: 0.02 }, linear],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez], at: [c.ax, c.ay, c.az], zoom: c.zoom, blur: c.blur, lamp: 1,
          slabs: RISES.map(([at, blank]) => run(blank, (t - at) * (blank[2] > 4 ? 4 : 2))),
        };
      });
      for (const say of said) say(t);
      low(t);
      cover.style.opacity = String(ramp(t, 17.4, 0.6, linear));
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
  length: 6,
  async build(stage) {
    const el = add(stage, `<div class="title"><p class="name"><span></span></p><p class="line">${TAGLINE}</p></div>`);
    const [name, line] = el.children as unknown as HTMLElement[];
    const draw = mark(name.firstElementChild!);
    const words = add(name, `<span>Handout Loud</span>`);
    return (t) => {
      draw(t);
      look(words, { x: -40 * (1 - ramp(t, 0.55, 0.9)), o: ramp(t, 0.55, 0.6) });
      look(line, { y: 24 * (1 - ramp(t, 1.5, 0.8)), o: ramp(t, 1.5, 0.7) });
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

const DESCRIPTION = "Distance in meters against time in seconds.";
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
  await press(/^Make it a heading/);
  type(await until(() => field(app)), DESCRIPTION);
  await press(/^Use this description/);
  await until(() => /red line/.test(field(app)?.value ?? ""));
  type(field(app)!, reworded(field(app)!.value, "steep line in Figure 1"));
  await press(/^Use these words/);
  await until(() => formula(app));
  write(app, "v=\\frac{d}{t}");
  await press(/^Use this equation/);
  await press(/^Yes, they name/);
  await until(() => find(app.doc(), "h2", /page is ready/));
}

const open: Scene = {
  name: "open",
  length: 18,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 700, [
      [0.3, 3.5, "A teacher drops in the Word file they already have."],
      [5.3, 9.2, "It reads the page aloud, close to how a screen reader would."],
      [9.6, 12.9, "The domes show where it says nothing."],
      [13.4, 17.7, "This one has seven spots to fix."],
    ]);
    const carry = await carried(app.win() as Window & typeof globalThis);
    const slide = glide(app.win() as Window & typeof globalThis);
    const file = add(stage, `<div class="file"><i></i>Quadratics practice.docx</div>`);
    const count = () => button(app, /spots to fix/);
    const cursor = mouse(stage, { x: 1660, y: 830 }, [
      { at: 0.4, over: 2, to: () => middle(app.frame, find(app.doc(), "p", /^Drop a Word|^Let go/), 1.6, 0.6) },
      { at: 4.1, over: 0.8, to: () => middle(app.frame, button(app, /^Play/)), click: true },
      { at: 5.6, over: 0.9, to: () => ({ x: 1500, y: 700 }) },
      { at: 12.4, over: 1, to: () => middle(app.frame, count()) },
    ]);
    let dropped = false;
    return (t) => {
      app.camera(path(t, [
        [0, { x: 646, y: 350, s: 1.28 }],
        [3, { x: 646, y: 366, s: 1.33 }, linear],
        [4, { x: 646, y: 301, s: 1.487 }],
        [12, { x: 656, y: 304, s: 1.5 }, linear],
        [13.8, { x: 902, y: 206, s: 2.15 }],
        [18, { x: 902, y: 204, s: 2.2 }, linear],
      ]));
      slide(t);
      const at = cursor(t);
      if (t > 1.7 && t < 2.8) carry("dragover");
      if (t >= 2.8 && !dropped) {
        dropped = true;
        carry("drop");
      }
      const falls = ramp(t, 2.8, 0.3);
      look(file, { x: at.x + 14, y: at.y + 20 + 30 * falls, s: 1 - 0.35 * falls, o: 1 - falls, rz: -3 + 3 * ramp(t, 0.4, 2) });
      app.words(t);
      return at;
    };
  },
};

const fix: Scene = {
  name: "fix",
  length: 24,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 602, [
      [0.4, 3.8, "Each spot gets fixed right where it is."],
      [5.8, 10.2, "The teacher writes the words. The app never makes them up."],
      [11, 15.2, "Anything that only works by eye gets said in words."],
      [20.2, 23.7, "Seven spots, then none."],
    ]);
    await opened(app);
    const slide = glide(app.win() as Window & typeof globalThis);
    let sentence = "";
    const on = (words: RegExp) => () => middle(app.frame, button(app, words));
    const cursor = mouse(stage, { x: 1330, y: 90 }, [
      { at: 0.5, over: 0.7, to: on(/spots to fix/), click: true },
      { at: 2.4, over: 0.7, to: on(/^Use this equation/), click: true },
      { at: 4.3, over: 0.6, to: on(/^Make it a heading/), click: true },
      { at: 9.2, over: 0.7, to: on(/^Use this description/), click: true },
      { at: 13.4, over: 0.7, to: on(/^Use these words/), click: true },
      { at: 16.9, over: 0.7, to: on(/^Use this equation/), click: true },
      { at: 18.7, over: 0.7, to: on(/^Yes, they name/), click: true },
      { at: 20, over: 1, to: () => ({ x: 1560, y: 760 }) },
    ]);
    return (t) => {
      slide(t);
      app.camera(path(t, [
        [0, { x: 646, y: 301, s: 1.487 }],
        [1.4, { x: 646, y: 301, s: 1.487 }],
        [2.6, { x: 662, y: 301, s: 1.52 }],
        [19.4, { x: 672, y: 303, s: 1.55 }, linear],
        [21, { x: 646, y: 301, s: 1.487 }],
      ]));
      if (t >= 6 && t < 9.3 && field(app)) type(field(app)!, DESCRIPTION.slice(0, Math.round(ramp(t, 6, 3, linear) * DESCRIPTION.length)));
      if (t >= 11 && t < 13.6 && field(app)) {
        sentence ||= field(app)!.value;
        const now = "steep line in Figure 1";
        type(field(app)!, reworded(sentence, now.slice(0, Math.round(ramp(t, 11.2, 1.9, linear) * now.length))));
      }
      if (t >= 14.9 && t < 17) write(app, ["", "v", "v=", "v=d", "v=\\frac{d}{}", "v=\\frac{d}{t}"][Math.min(5, Math.floor((t - 14.9) / 0.32))]);
      app.words(t);
      return cursor(t);
    };
  },
};

const after: Scene = {
  name: "after",
  length: 9,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 602, [[0.3, 4.6, "Now each blank says what it is."], [5, 8.7, "And the student can type in it."]]);
    await opened(app);
    await mended(app);
    const line = await until(() => [...app.doc().querySelectorAll("ol > li")].find((li) => /edit, blank 3/.test(li.textContent!)));
    line.scrollIntoView({ block: "center", behavior: "instant" });
    const cursor = mouse(stage, { x: 1100, y: 800 }, [
      { at: 0.1, over: 0.8, to: () => middle(app.frame, line.querySelector("button")), click: true },
      { at: 1.6, over: 1.2, to: () => ({ x: 520, y: 820 }) },
    ]);
    return (t) => {
      app.camera(path(t, [[0, { x: 760, y: 275, s: 1.72 }], [9, { x: 800, y: 262, s: 2.1 }, linear]]));
      app.words(t);
      return cursor(t);
    };
  },
};

/** When the student presses Tab, and when they type. The sounds use these too. */
export const KEYS = { tab: [4.2, 4.9, 5.6, 10.6], first: 6, two: 9, second: 10.9, three: 14 };

const student: Scene = {
  name: "student",
  length: 18,
  async build(stage) {
    const app = await screen(stage, "/", 1292, 602, [
      [0.3, 3.7, "The student gets one page, in one file."],
      [4.1, 8.4, "The keyboard is enough."],
      [14.4, 17.7, "It works offline, and nothing is uploaded."],
    ]);
    await opened(app);
    await mended(app);
    const win = app.win();
    const address = await new Promise<string>((resolve) => {
      win.open = (url) => (resolve(String(url)), null);
      button(app, /^See it as the student/)!.click();
    });
    app.frame.src = address;
    await new Promise((resolve) => app.frame.addEventListener("load", resolve, { once: true }));
    const fields = await until(() => {
      const all = [...app.doc().querySelectorAll<HTMLInputElement>("main input, main textarea")];
      return all.length > 3 && all;
    });
    const slide = glide(app.win() as Window & typeof globalThis);
    const key = add(stage, `<div class="key">Tab</div>`);
    for (const clip of ["first", "two", "second", "three"] as const) window.cues.push({ clip, at: KEYS[clip], to: voice[clip].seconds });
    let focused = -1;
    return (t) => {
      slide(t);
      app.camera(path(t, [[0, { x: 646, y: 301, s: 1.487 }], [4, { x: 640, y: 296, s: 1.52 }, linear], [6.4, { x: 560, y: 300, s: 1.85 }], [14, { x: 575, y: 300, s: 1.95 }, linear], [16, { x: 646, y: 301, s: 1.487 }]]));
      const at = KEYS.tab.filter((tab) => t >= tab).length - 1;
      if (at !== focused && at >= 0) {
        focused = at;
        fields[at].focus({ preventScroll: true });
        fields[at].scrollIntoView({ block: "center" });
      }
      if (t >= KEYS.two + 0.05) type(fields[2], "2");
      if (t >= KEYS.three + 0.05) type(fields[3], "3");
      const down = KEYS.tab.some((tab) => t >= tab - 0.06 && t < tab + 0.12);
      key.style.setProperty("--up", down ? "3px" : "12px");
      look(key, { y: down ? 9 : 0, o: ramp(t, 3.7, 0.3) - ramp(t, 11.4, 0.3) });
      app.words(t);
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

const built: Scene = {
  name: "built",
  length: 15,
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
    const second = add(stage, `<div class="tests"><ol>${Array.from({ length: 59 }, (_, i) => `<li class="${i > 54 ? "flagged" : ""}"></li>`).join("")}</ol><p>Not tested by a blind student yet. That comes next.<br>Built with Claude Code.</p></div>`);
    const squares = [...second.querySelectorAll("li")];
    add(stage, `<div class="kerb" style="background:#000"></div>`);
    const says = captions(stage, [
      [0.2, 5, "Word keeps every equation as a tree."],
      [5.3, 10.3, "Handout Loud walks the tree and says each part in order."],
      [10.7, 14.8, "55 of 59 equations from other people's files came out right. It flagged the other four."],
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
      look(second, { o: ramp(t, 10.6, 0.3) });
      squares.forEach((square, i) => look(square, { s: 0.6 + 0.4 * ramp(t, 10.7 + i * 0.022, 0.35), o: ramp(t, 10.7 + i * 0.022, 0.2) }));
      says(t);
    };
  },
};

// ---- The same question, answered ----

export const ANSWERS = { first: 0.9, two: 3.6, second: 4.4, three: 7.3, all: 8.4, lamp: 10.9 };

const close: Scene = {
  name: "close",
  length: 18,
  async build(stage) {
    const see = lens(stage, printed(["2", "3"]));
    night(stage);
    const line = add(stage, `<p class="answer"><span>x</span><span>equals</span><b><i></i><em>2</em></b><span>or</span><span>x</span><span>equals</span><b><i></i><em>3</em></b></p>`);
    const parts = [...line.children] as HTMLElement[];
    const A = ANSWERS;
    const { first, second, solved } = voice;
    for (const [clip, at] of [["first", A.first], ["two", A.two], ["second", A.second], ["three", A.three], ["solved", A.all]] as [Clip, number][]) window.cues.push({ clip, at, to: voice[clip].seconds });
    // When each part of the line first appears, and when the last reading reaches it.
    const comes = [A.first, A.first + first.marks[1], A.first + first.marks[2], A.second, A.second + second.marks[1], A.second + second.marks[2], A.second + second.marks[3]];
    const again = solved.marks.map((m) => A.all + m);
    const low = captions(stage, [[11.6, 14, "The same question. Now it can be answered."]]);
    const cover = add(stage, `<div class="cover" style="background:#000;z-index:31"></div>`);
    const end = add(stage, `<div class="title" style="z-index:32"><p class="name"><span></span><span>Handout Loud</span></p><p class="line">${TAGLINE}</p>${ADDRESS && `<p class="address">${ADDRESS}</p>`}</div>`);
    const draw = mark(end.querySelector(".name span")!);
    return (t) => {
      see(t, (t) => {
        const x = mix(0, 9, ramp(t, 10.8, 3.8, linear));
        return { eye: [31 + x, 19, 66], at: [38 + x, 0, 45], zoom: 1.5, blur: 0.42, lamp: t < 14.6 ? catches(t, A.lamp) : 0 };
      });
      const gone = ramp(t, 11, 0.4);
      parts.forEach((part, i) => {
        const lit = t >= again[0] ? (t >= again[i] ? 1 : 0.35) : 1;
        part.style.opacity = String(ramp(t, comes[i] - 0.04, 0.14, linear) * lit * (1 - gone));
        const typed = i === 2 ? A.two : A.three;
        if (part.matches("b")) for (const inner of part.children) (inner as HTMLElement).style.opacity = t >= typed ? "1" : "0";
      });
      low(t);
      cover.style.opacity = String(ramp(t, 14, 0.5, linear));
      draw(t - 14.5);
      look(end, { o: ramp(t, 14.5, 0.5), s: 1 + (t - 14.5) * 0.005 });
    };
  },
};

export const scenes: Scene[] = [dark, platform, rise, title, open, fix, after, student, built, close];
