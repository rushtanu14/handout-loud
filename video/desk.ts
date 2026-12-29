// The teacher's part, in the real app: one press for what is certain, two sentences that only a teacher can write, and what there
// is to hand out.
import { strFromU8, unzipSync } from "fflate";
import { toPage } from "../core/page.ts";
import { readDocx } from "../core/read-docx.ts";
import { writeDocx } from "../core/write-docx.ts";
import { withSteps } from "../web/lib/engine.ts";
import { type App, BOTH, DESK, FILE, pose, saves, screen, until } from "./app.ts";
import { add, find, inOut, linear, look, mix, mouse, openApp, path, ramp, type Scene, table, type } from "./kit.ts";
import { kept } from "./kept.ts";
import { lampAt } from "./night.ts";
import { paper, places } from "./paper.ts";
import { fixes, QUESTION, SENTENCE } from "./teacher.ts";

const button = (app: App, words: RegExp) => find(app.doc(), "button", words);
const strip = (app: App) => app.doc().querySelector("button.strip");
/** Does each thing once, as soon as it is its time. */
function inTime(...acts: [at: number, act: () => void][]) {
  let next = 0;
  return (t: number) => {
    while (next < acts.length && t >= acts[next][0]) acts[next++][1]();
  };
}

/**
 * When what is heard now and then is played, and when the pile is done. After that press the film cuts to the paper, where one
 * blank empties close by and then the `many` others. The sounds use these too.
 */
export const PRESS = { play: 1.9, all: 12.1, cut: 12.9, first: [13.2, 0.9], others: [15.2, 0.6], apart: 0.15, many: 9 } as const;

export const press: Scene = {
  name: "press",
  length: 18,
  async build(stage) {
    const app = await screen(stage, await kept("nothing"), 1440, 900, [
      [0.1, 2.7, "Ten of the 14 can be done for you."],
      [4, 8.5, "Made to sound like NVDA, a free screen reader."],
      [14.2, 17.8, "The other four need someone who knows the lesson."],
    ]);
    const all = await until(() => strip(app) && button(app, /^Do these 10/));
    const row = button(app, /^Now ".*x2 - 5x/)!;
    const { left, top, width, height } = row.getBoundingClientRect();
    /** So close that the column fills the picture. */
    const near = pose(left + width / 2, top + height / 2 - 10, 4.1, 10, -9, 1.5);
    // The sheet as it is after that press, and on it the strips that were there before.
    const [sheet, was] = await Promise.all([paper("sure"), places("before")]);
    const spot = (name: string) => name.replace(/,.*,/, ""); // what is there and in which line, without what is wrong with it
    const stay = new Set(sheet.mats.map(([name]) => spot(name)));
    const go = was.mats.filter(([name]) => !stay.has(spot(name)));
    const blank = go.find(([name]) => /^Blank.*line 11$/.test(name))![1];
    const others = go.map(([, mat]) => mat).filter((mat) => mat !== blank);
    if (others.length !== PRESS.many || stay.size !== 4) throw new Error(`${go.length} strips go now, and ${stay.size} stay.`);
    const see = table(stage, sheet);
    const cursor = mouse(stage, { x: 1700, y: 1130 }, [
      { at: PRESS.play - 1.2, over: 1, to: () => app.middle(row, 0.03, 0.25), click: true },
      { at: 2.9, over: 0.8, to: () => ({ x: 1810, y: 830 }) },
      { at: PRESS.all - 1.3, over: 1.1, to: () => app.middle(all), click: true },
    ]);
    return (t) => {
      see(t, (t) => {
        if (t < PRESS.cut) return null;
        const c = path(t, [
          [PRESS.cut, { ex: blank.x - 5, ey: 10, ez: blank.z + 23, ax: blank.x + 4, az: blank.z + 2, blur: 0.3, wide: 42 }],
          [14.1, { ex: blank.x - 3.6, ey: 10.6, ez: blank.z + 23, ax: blank.x + 5, az: blank.z + 2, blur: 0.3, wide: 42 }, linear],
          // So high in the picture that the four strips that stay are not under the words.
          [16.1, { ex: 72, ey: 124, ez: 214, ax: 62, az: 98, blur: 0.05, wide: 98 }],
          [18, { ex: 78, ey: 122, ez: 208, ax: 63, az: 97, blur: 0.05, wide: 96 }, linear],
        ]);
        const sinking = ([from, seconds]: readonly [number, number], later = 0) => 1 - ramp(t, from + later, seconds, inOut);
        return {
          eye: [c.ex, c.ey, c.ez],
          at: [c.ax, c.az],
          zoom: 1.6,
          blur: c.blur,
          light: lampAt(1, c.ax, c.az, c.wide),
          mats: [
            ...sheet.mats.map(([, mat]) => mat),
            { ...blank, up: sinking(PRESS.first) },
            ...others.map((mat, i) => ({ ...mat, up: sinking(PRESS.others, i * PRESS.apart) })),
          ].filter(({ up }) => up !== 0),
        };
      });
      const onPaper = t >= PRESS.cut;
      stage.querySelector<SVGElement>(".arrow")!.style.opacity = onPaper ? "0" : "1";
      app.camera(
        path(t, [
          [0, { ...DESK, rz: DESK.rz + 0.6 }],
          [0.6, { ...DESK, rz: DESK.rz + 1 }, linear],
          [2.5, near],
          [10.1, { ...near, s: 4.3, ry: -4, rz: 0.5 }, linear],
          [11.5, BOTH],
          [14, { ...BOTH, s: 1.52, rx: 7 }, linear],
        ]),
        { on: onPaper ? 0 : 1 },
      );
      app.words(t);
      return cursor(t);
    };
  },
};

/** From the picture on the paper to the form where somebody writes what it shows. */
const FORM = 2.7;
/**
 * When each text is typed, from the first letter to the last, and when it is used. After the second one the film cuts to the paper,
 * where the strips sink and the words change. The sounds use these too.
 */
export const WRITE = { graph: [1, 6.2], used: 7, files: 7.6, next: 10.7, question: [11.8, 13.6], usedToo: 14.4, sinks: [15.1, 0.9] } as const;

/** The old question, letter by letter to the new one: "red" goes, "steep" comes, and "on the right" goes. */
function rewritten(old: string): string[] {
  const [start, rest] = old.split("red");
  const [middle, end] = rest.split(" on the right");
  const right = " on the right";
  return [
    ...["red", "re", "r", "", "s", "st", "ste", "stee", "steep"].map((word) => start + word + rest),
    ...Array.from(right, (_, i) => `${start}steep${middle}${right.slice(0, right.length - 1 - i)}${end}`),
  ];
}

export const sentence: Scene = {
  name: "sentence",
  length: 18,
  async build(stage) {
    const app = await screen(stage, await kept("sure"), 1440, 1560, [
      [0.3, 3.1, "No AI guesses what a graph shows."],
      [3.4, 6.7, "The teacher can see it, and knows the lesson."],
      [7, 10.7, "The same sentence goes into both files."],
      [11, 14.4, "“Red line” says nothing if you cannot see it."],
      [14.6, 17.7, "So the question gets new words too."],
    ]);
    (await until(() => strip(app) && button(app, /^Next spot/))).click();
    const field = () => app.doc().querySelector<HTMLTextAreaElement>("form textarea");
    await until(field);

    // The same sentence in the two files, taken out of what the app makes of them.
    const bytes = new Uint8Array(await (await fetch("/sample.docx")).arrayBuffer());
    const steps = fixes(bytes);
    const word = /descr="(Two[^"]*)"/.exec(strFromU8(unzipSync(writeDocx(bytes, steps).bytes)["word/document.xml"]))![1];
    const page = /<img[^>]* alt="(Two[^"]*)"/.exec(toPage(withSteps(readDocx(bytes), steps), FILE, "film"))![1];
    if (word !== SENTENCE || page !== SENTENCE) throw new Error("The sentence stands in the files in another way now.");
    const files = add(
      stage,
      `<div class="both"><p>The Word file<code>descr="<mark>${word}</mark>"</code></p><p>The student's page<code>alt="<mark>${page}</mark>"</code></p></div>`,
    );
    const [first, second] = [...files.children] as HTMLElement[];

    // Nobody has seen the graph yet, so the sheet stays in the dark and the lamp stays with the column.
    add(app.el, `<div class="cover"></div>`);
    /** How close, and how far below the top of the text box or the headline the picture ends, so that its edges cut no line. */
    const looks = { graph: [2.42, 270], files: [2.2, 318], question: [2.86, 196] };
    let [filmed, since] = ["graph" as keyof typeof looks, 0];
    /** The form while one is open, and else the head of the column. Between them the picture is cut, as the app does it too. */
    const shot = (t: number) => {
      const writes = field();
      const { left, top, width } = (writes ?? app.doc().querySelector("#standing")!).getBoundingClientRect();
      const now = writes ? (t < WRITE.next ? "graph" : "question") : "files";
      if (filmed !== now) [filmed, since] = [now, t];
      const s = looks[now][0] * (1 + 0.006 * (t - since));
      const drift = ramp(t, since, 6, linear);
      return {
        // The form a little to the left, so that not half of what is left of it is dark.
        x: now === "files" ? left - 41 + 960 / s : left + width / 2 + 125 / s,
        y: top + looks[now][1] - 448 / s,
        s,
        ...{
          graph: { rx: 13, ry: -13 + 6 * drift, rz: 1.4 },
          files: { rx: 9, ry: 7 - 3 * drift, rz: -0.8 },
          question: { rx: 12, ry: 12 - 6 * drift, rz: -1.2 },
        }[now],
      };
    };
    const [sheet, changed] = await Promise.all([paper("sure"), paper("words")]);
    const mats = sheet.mats.map(([, mat]) => mat);
    const graph = mats.reduce((a, b) => (b.wide * b.deep > a.wide * a.deep ? b : a));
    const line = sheet.mats.filter(([name]) => /line 10$/.test(name)).map(([, mat]) => mat);
    const [red] = line;
    const see = table(stage, sheet);
    const seeNew = table(stage, changed);
    const ink = stage.lastElementChild as HTMLElement;
    const texts = rewritten("Use the red line in the graph on the right to find the speed of the cart.");
    if (texts.at(-1) !== QUESTION) throw new Error("The new question is another one now.");
    const cursor = mouse(stage, { x: 1500, y: 1130 }, [
      { at: 5.8, over: 1, to: () => app.middle(button(app, /^Use this description/)), click: true },
      { at: 9.6, over: 0.9, to: () => app.middle(button(app, /^Next spot/)), click: true },
      // The picture is cut here, and the mouse waits next to the buttons.
      { at: WRITE.next + 0.02, over: 0.01, to: () => ({ x: 1480, y: 800 }) },
      { at: 13.2, over: 1, to: () => app.middle(button(app, /^Use these words/)), click: true },
    ]);
    return (t) => {
      // The question on the paper, so close that the graph stays out of the picture.
      const question = (t: number) => {
        const c = path(t, [
          [WRITE.usedToo, { ex: red.x + 10, ey: 12, ez: red.z + 20, ax: red.x + 3.2, az: red.z + 0.8, blur: 0.24, wide: 42 }],
          [18, { ex: red.x + 7, ey: 11.6, ez: red.z + 20, ax: red.x + 2.8, az: red.z + 0.8, blur: 0.24, wide: 42 }, linear],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez] as [number, number, number],
          at: [c.ax, c.az] as [number, number],
          zoom: 1.6,
          blur: c.blur,
          light: lampAt(1, c.ax, c.az, c.wide),
        };
      };
      const rest = mats.filter((mat) => mat !== graph && !line.includes(mat));
      // The new words go over the old ones from left to right, as somebody writes.
      const written = mix(30, 100, ramp(t, WRITE.sinks[0] + 0.3, 0.9, linear));
      ink.style.maskImage = `linear-gradient(90deg, #000 ${written}%, transparent ${written + 4}%)`;
      seeNew(t, (t) => (t < WRITE.sinks[0] + 0.3 ? null : { ...question(t), mats: rest }));
      see(t, (t) => {
        if (t >= WRITE.usedToo) {
          const sinking = line.map((mat, i) => ({ ...mat, up: 1 - ramp(t, WRITE.sinks[0] + i * 0.15, WRITE.sinks[1], inOut) }));
          return { ...question(t), mats: [...rest, ...sinking.filter(({ up }) => up !== 0)] };
        }
        if (t >= FORM) return null;
        const [x, z] = [graph.x + graph.wide / 2, graph.z + graph.deep / 2];
        const c = path(t, [
          [0, { ex: 78, ey: 64, ez: 128, ax: 66, az: 66, blur: 0.08, wide: 70 }],
          [1.7, { ex: x - 34, ey: 20, ez: z + 44, ax: x - 4, az: z + 2, blur: 0.2, wide: 52 }],
          [FORM, { ex: x - 31, ey: 19.4, ez: z + 43, ax: x - 3, az: z + 2, blur: 0.2, wide: 52 }, linear],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez],
          at: [c.ax, c.az],
          zoom: 1.6,
          blur: c.blur,
          light: lampAt(1, c.ax, c.az, c.wide),
          mats,
        };
      });
      const onPaper = t < FORM || t >= WRITE.usedToo;
      stage.querySelector<SVGElement>(".arrow")!.style.opacity = onPaper ? "0" : "1";
      app.camera(shot(t), { on: onPaper ? 0 : 1 });
      const box = field();
      const typing = ([start, end]: readonly [number, number], many: number) =>
        Math.floor(ramp(t, start, end - start, linear) * many);
      if (box && t < WRITE.used) {
        const text = SENTENCE.slice(0, typing(WRITE.graph, SENTENCE.length));
        if (box.value !== text) type(box, text);
      } else if (box && t > WRITE.next + 0.2 && t < WRITE.usedToo) {
        const text = texts[typing(WRITE.question, texts.length - 1)];
        if (t >= WRITE.question[0] && box.value !== text) type(box, text);
      }
      const here = ramp(t, WRITE.files, 0.5) - ramp(t, WRITE.next - 0.3, 0.3);
      const slip = { rx: 6, ry: -11 + 4 * ramp(t, WRITE.files, 3, linear) };
      look(first, { ...slip, x: 260 * (1 - ramp(t, WRITE.files, 0.7)), rz: 1.1 + 5 * (1 - ramp(t, WRITE.files, 0.7)), o: here });
      look(second, {
        ...slip,
        x: 260 * (1 - ramp(t, WRITE.files + 0.35, 0.7)),
        rz: -0.7 + 5 * (1 - ramp(t, WRITE.files + 0.35, 0.7)),
        o: Math.min(here, ramp(t, WRITE.files + 0.35, 0.5)),
      });
      app.words(t);
      return cursor(t);
    };
  },
};

/** Which keys are pressed in the student's page and when, and when the Word file is saved. The sounds use these too. */
export const HAND = {
  keys: [
    [1.4, "\t"],
    [1.85, "\t"],
    [2.3, "\t"],
    [2.9, "2"],
    [3.6, "\t"],
    [4.2, "3"],
  ],
  save: 7.4,
} as const;

/** Where the student's page lies, to the right of the app. */
const LEFT = 1910;

export const hand: Scene = {
  name: "hand",
  length: 12,
  async build(stage) {
    const app = await screen(stage, await kept("all"), 1440, 1420, [
      [0.3, 2.9, "The student gets a page of their own."],
      [3.1, 7, "One file. It works offline, and with the keyboard alone."],
      [7.4, 11.7, "The Word file gets every fix except the boxes."],
    ]);
    (await until(() => button(app, /^Finish$/))).click();
    // The file that the app hands over for the student, opened next to the app as a page of its own.
    const files = saves(app);
    (await until(() => button(app, /^Save the page/))).click();
    const { href } = await until(() => files[0]);
    // What the app says about that file goes away again with the next one, so the scene begins without it.
    (await until(() => button(app, /^Back to the sheet/))).click();
    (await until(() => button(app, /^Finish$/))).click();
    await until(() => button(app, /^Save the Word file/));
    const own = await openApp(app.world, href, { width: 880, height: 600, className: "screen" });
    // Between the app and the page there is room for the Word file.
    look(own.el, { x: LEFT, y: 34, z: 6, rz: 1.6 });
    const tag = add(own.el.parentElement!, `<p class="file-name">The student's page</p>`);
    look(tag, { x: LEFT, y: 26, z: 6, rz: 1.6 });
    const boxes = own.doc().querySelectorAll("input");
    const [two, three] = [boxes[2].getBoundingClientRect(), boxes[3].getBoundingClientRect()];
    /** The line with the first two answers. */
    const [x, y] = [LEFT + (two.left + three.right) / 2, 34 + two.top];
    const question = pose(x, y - 22, 2.5, 15, 11, 0.2);
    const save = button(app, /^Save the Word file/)!;
    const offer = save.parentElement!.getBoundingClientRect();
    /** What there is to hand out, next to the button it comes from: the Word file and the page. */
    const both = pose(1872, 322, 0.93, 24, -5, -2.4);
    const copy = add(app.world, `<div class="file"><i></i>${FILE.replace(".docx", " fixed.docx")}</div>`);
    const glow = add(stage, `<div class="glow"></div>`);
    const go = inTime([1.2, () => own.frame.focus()]);
    const cursor = mouse(stage, { x: -60, y: 700 }, [
      { at: 6.1, over: 1.1, to: () => app.middle(save), click: true },
      { at: 8, over: 0.9, to: () => ({ x: 560, y: 830 }) },
    ]);
    return (t) => {
      go(t);
      app.camera(
        path(t, [
          [0, pose(LEFT + 414, 236, 1.42, 32, 9, -7)],
          [1.2, pose(LEFT + 410, 240, 1.48, 30, 9, -6), linear],
          [2.6, question],
          [5.4, { ...question, s: 2.7, ry: 5 }, linear],
          [6.9, both],
          [12, { ...both, s: 0.96, rz: -1.2 }, linear],
        ]),
        { open: 1 - 0.6 * ramp(t, 5.4, 1.5) },
      );
      // The copy comes out from under the button and stays on the desk.
      const lands = ramp(t, HAND.save + 1.9, 1.2, inOut);
      look(copy, {
        x: mix(offer.left + 20, 1440, lands),
        y: mix(offer.top, 330, lands),
        z: 12 + 70 * Math.sin(Math.PI * lands),
        rz: -4 + 7 * lands,
        o: ramp(t, HAND.save + 1.9, 0.2),
      });
      // Out of the headlight of the train.
      glow.style.opacity = String(1 - ramp(t, 0, 0.9, inOut));
      app.words(t);
      return { ...cursor(t), typed: HAND.keys.flatMap(([at, key]) => (t >= at ? [key] : [])).join("") };
    };
  },
};
