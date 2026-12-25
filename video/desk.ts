// The teacher's part, in the real app: one press for what is certain, two sentences that only a teacher can write, and what there
// is to hand out.
import { strFromU8, unzipSync } from "fflate";
import { toPage } from "../core/page.ts";
import { readDocx } from "../core/read-docx.ts";
import { writeDocx } from "../core/write-docx.ts";
import { withSteps } from "../web/lib/engine.ts";
import { type App, BOTH, FILE, screen, until } from "./app.ts";
import { add, find, linear, look, middle, mouse, path, ramp, type Scene, type } from "./kit.ts";
import { kept } from "./kept.ts";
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

/** When what is heard now and then is played, and when the pile is done. The sounds use these too. */
export const PRESS = { play: 2.4, all: 12.7 };

export const press: Scene = {
  name: "press",
  length: 18,
  async build(stage) {
    stage.className = "";
    const app = await screen(stage, await kept("nothing"), 1440, 900, [
      [0.3, 2.9, "Ten of the 14 can be done for you."],
      [14.2, 17.8, "The other four need someone who knows the lesson."],
    ]);
    const all = await until(() => strip(app) && button(app, /^Do these 10/));
    const row = button(app, /^Now ".*x2 - 5x/)!;
    const { left, top, width, height } = row.getBoundingClientRect();
    /** So close that the column fills the picture. */
    const near = { x: left + width / 2, y: top + height / 2 - 24, s: 4.6 };
    /** The names of the four that are left. */
    const four = { x: 1095, y: 292, s: 1.9 };
    const cursor = mouse(stage, { x: 1700, y: 1130 }, [
      { at: 1.2, over: 1, to: () => middle(app.frame, row, 0.03, 0.25), click: true },
      { at: 3.4, over: 0.8, to: () => ({ x: 1810, y: 830 }) },
      { at: PRESS.all - 1.3, over: 1.1, to: () => middle(app.frame, all), click: true },
      { at: PRESS.all + 0.6, over: 1, to: () => ({ x: 1990, y: 760 }) },
    ]);
    return (t) => {
      app.camera(
        path(t, [
          [0, BOTH],
          [1, BOTH, linear],
          [3, near],
          [10.6, { ...near, s: 4.66 }, linear],
          [11.8, BOTH],
          [14, BOTH, linear],
          [15.6, four],
          [18, { ...four, s: 1.93 }, linear],
        ]),
      );
      app.words(t);
      return cursor(t);
    };
  },
};

/** When each text is typed, from the first letter to the last, and when it is used. The sounds use these too. */
export const WRITE = { graph: [1, 6.2], used: 7, files: 7.6, next: 10.7, question: [11.8, 13.6], usedToo: 14.4 } as const;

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
    stage.className = "";
    const app = await screen(stage, await kept("sure"), 1440, 1560, [
      [0.3, 3.1, "No AI guesses what a graph shows."],
      [3.4, 6.7, "A teacher knows what the question needs."],
      [7.2, 10.6, "The same sentence goes into the Word file and the student's page."],
      [11, 14.1, "“The red line” says nothing to someone who cannot see it."],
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

    // Nobody has seen the graph yet, so the sheet stays covered and the camera stays with the column.
    add(app.el, `<div class="cover" style="right:auto;width:916px;background:${app.el.parentElement!.style.background}"></div>`);
    /** How close, and how far below the top of the text box or the headline the picture ends, so that its edges cut no line. */
    const looks = { graph: [2.42, 222], files: [2.2, 318], question: [2.86, 152], column: [2.55, 335] };
    let [filmed, since] = ["graph" as keyof typeof looks, 0];
    /** The form while one is open, and else the head of the column. Between them the picture is cut, as the app does it too. */
    const shot = (t: number) => {
      const writes = field();
      const { left, top, width } = (writes ?? app.doc().querySelector("#standing")!).getBoundingClientRect();
      const now = writes ? (t < WRITE.next ? "graph" : "question") : t < WRITE.usedToo ? "files" : "column";
      if (filmed !== now) [filmed, since] = [now, t];
      const s = looks[now][0] * (1 + 0.003 * (t - since));
      return { x: now === "files" ? left - 41 + 960 / s : left + width / 2, y: top + looks[now][1] - 448 / s, s };
    };
    const texts = rewritten("Use the red line in the graph on the right to find the speed of the cart.");
    if (texts.at(-1) !== QUESTION) throw new Error("The new question is another one now.");
    const cursor = mouse(stage, { x: 1500, y: 1130 }, [
      { at: 5.8, over: 1, to: () => middle(app.frame, button(app, /^Use this description/)), click: true },
      { at: 9.6, over: 0.9, to: () => middle(app.frame, button(app, /^Next spot/)), click: true },
      { at: 13.2, over: 1, to: () => middle(app.frame, button(app, /^Use these words/)), click: true },
      { at: 14.45, over: 0.8, to: () => ({ x: -60, y: 800 }) },
    ]);
    return (t) => {
      app.camera(shot(t));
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
      look(first, { x: 60 * (1 - ramp(t, WRITE.files, 0.7)), o: here });
      look(second, { x: 60 * (1 - ramp(t, WRITE.files + 0.35, 0.7)), o: Math.min(here, ramp(t, WRITE.files + 0.35, 0.5)) });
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

export const hand: Scene = {
  name: "hand",
  length: 12,
  async build(stage) {
    stage.className = "";
    const app = await screen(stage, await kept("all"), 1440, 1200, [
      [0.3, 2.9, "The student gets a page of their own."],
      [3.1, 6.6, "It is one file. It works offline, and with the keyboard alone."],
      [7.3, 11.8, "The Word file gets the same fixes. The answer boxes are only on the page."],
    ]);
    (await until(() => button(app, /^Finish$/))).click();
    const live = await until(() => app.doc().querySelector<HTMLIFrameElement>("iframe[sandbox]"));
    const page = live.getBoundingClientRect();
    /** From the line for the name to the first two answers. */
    const question = { x: page.left + 304, y: page.top + 326, s: 2.6 };
    const save = button(app, /^Save the Word file/)!;
    const offer = save.parentElement!.getBoundingClientRect();
    /** The button and what comes of it, from the rule above them on. */
    const file = { x: offer.left + offer.width / 2, y: offer.top - 26 + 448 / 2.55, s: 2.55 };
    const go = inTime([1.2, () => live.focus()]);
    const cursor = mouse(stage, { x: 1990, y: 300 }, [
      { at: 6.1, over: 1.1, to: () => middle(app.frame, save), click: true },
      { at: 8, over: 0.9, to: () => ({ x: 1990, y: 700 }) },
    ]);
    return (t) => {
      go(t);
      app.camera(
        path(t, [
          [0, BOTH],
          [0.3, BOTH, linear],
          [1.4, question],
          [5.2, { ...question, s: 2.64 }, linear],
          [6.6, file],
          [12, { ...file, s: 2.59 }, linear],
        ]),
      );
      app.words(t);
      return { ...cursor(t), typed: HAND.keys.flatMap(([at, key]) => (t >= at ? [key] : [])).join("") };
    };
  },
};
