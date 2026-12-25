// The teacher's part, in the real app: one press for what is certain, two sentences that only a teacher can write, and what there is to hand out.
import { strFromU8, unzipSync } from "fflate";
import { toPage } from "../core/page.ts";
import { readDocx } from "../core/read-docx.ts";
import { writeDocx } from "../core/write-docx.ts";
import { withSteps } from "../web/lib/engine.ts";
import { type App, FILE, screen, until } from "./app.ts";
import { add, find, inOut, linear, look, middle, mix, mouse, path, ramp, type Scene, type } from "./kit.ts";
import { kept } from "./kept.ts";
import { fixes, QUESTION, SENTENCE } from "./teacher.ts";

const button = (app: App, words: RegExp) => find(app.doc(), "button", words);
const strip = (app: App) => app.doc().querySelector("button.strip");
const WHOLE = { x: 720, y: 336, s: 1.3334 };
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
    const app = await screen(stage, await kept("nothing"), 1440, 672, [
      [0.3, 2.9, "Ten of the 14 can be done for you."],
      [11.6, 14.3, "It does what it can know."],
      [14.7, 17.8, "Four need a teacher."],
    ]);
    const all = await until(() => strip(app) && button(app, /^Do these 10/));
    const row = button(app, /^Now ".*x2 - 5x/)!;
    const { left, top, height } = row.getBoundingClientRect();
    /** Close, but above the band. */
    const band = app.doc().querySelector("[aria-label=Listen]")!.getBoundingClientRect().top;
    const near = { x: left - 24 + 960 / 3, y: Math.min(top + height / 2, band - 452 / 3), s: 3 };
    /** How far the page moves up meanwhile, so that the band hides nothing of what is read. */
    const up = Math.max(0, top + height + 14 - band);
    const cursor = mouse(stage, { x: 1700, y: 1130 }, [
      { at: 1.2, over: 1, to: () => middle(app.frame, row, 0.03, 0.25), click: true },
      { at: 3.4, over: 0.8, to: () => ({ x: 700, y: 830 }) },
      { at: PRESS.all - 1.3, over: 1.1, to: () => middle(app.frame, all), click: true },
      { at: PRESS.all + 0.6, over: 1, to: () => ({ x: 1990, y: 760 }) },
    ]);
    return (t) => {
      app.doc().scrollingElement!.scrollTop = up * (ramp(t, 1, 2, inOut) - ramp(t, 10.6, 1, inOut));
      app.camera(path(t, [[0, WHOLE], [1, WHOLE, linear], [3, near], [10.6, { ...near, s: 3.08 }, linear], [11.6, WHOLE], [18, { x: 716, y: 334, s: 1.35 }, linear]]));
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
      [7.8, 10.6, "One sentence, two files."],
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
    const files = add(stage, `<div class="both"><p>The Word file<code>descr="<mark>${word}</mark>"</code></p><p>The student's page<code>alt="<mark>${page}</mark>"</code></p></div>`);
    const [first, second] = [...files.children] as HTMLElement[];

    /** The camera stays right of the sheet, because nobody has seen the graph yet. */
    const S = 2.2;
    const focus = () => {
      const box = field()?.getBoundingClientRect();
      return box ? box.top + 48 : app.doc().querySelector("#standing")!.getBoundingClientRect().top + 130;
    };
    let [from, to, since] = [focus(), focus(), -9];
    const moved = (t: number) => () => ([from, since] = [mix(from, to, ramp(t, since, 0.8, inOut)), t]);
    const texts = rewritten("Use the red line in the graph on the right to find the speed of the cart.");
    if (texts.at(-1) !== QUESTION) throw new Error("The new question is another one now.");
    const go = inTime([WRITE.used, moved(WRITE.used)], [WRITE.next, moved(WRITE.next)], [WRITE.usedToo, moved(WRITE.usedToo)]);
    const cursor = mouse(stage, { x: 1500, y: 1130 }, [
      { at: 5.8, over: 1, to: () => middle(app.frame, button(app, /^Use this description/)), click: true },
      { at: 9.6, over: 0.9, to: () => middle(app.frame, button(app, /^Next spot/)), click: true },
      { at: 11.2, over: 0.8, to: () => ({ x: 1180, y: 800 }) },
      { at: 13.2, over: 1, to: () => middle(app.frame, button(app, /^Use these words/)), click: true },
      { at: 15, over: 1, to: () => ({ x: 1990, y: 760 }) },
    ]);
    return (t) => {
      go(t);
      to = focus();
      app.camera({ x: 904 + 960 / S, y: mix(from, to, ramp(t, since, 0.8, inOut)), s: S });
      const box = field();
      const typing = ([start, end]: readonly [number, number], many: number) => Math.floor(ramp(t, start, end - start, linear) * many);
      if (box && t < WRITE.used) {
        const text = SENTENCE.slice(0, typing(WRITE.graph, SENTENCE.length));
        if (box.value !== text) type(box, text);
      } else if (box && t > WRITE.next + 0.2 && t < WRITE.usedToo) {
        const text = texts[typing(WRITE.question, texts.length - 1)];
        if (t >= WRITE.question[0] && box.value !== text) type(box, text);
      }
      const here = ramp(t, WRITE.files, 0.5) - ramp(t, WRITE.next - 0.1, 0.4);
      look(first, { x: 60 * (1 - ramp(t, WRITE.files, 0.7)), o: here });
      look(second, { x: 60 * (1 - ramp(t, WRITE.files + 0.35, 0.7)), o: Math.min(here, ramp(t, WRITE.files + 0.35, 0.5)) });
      app.words(t);
      return cursor(t);
    };
  },
};

/** When the student's two answers are typed, and when the Word file is saved. The sounds use these too. */
export const HAND = { answers: [2.7, 4], save: 7.5 } as const;

export const hand: Scene = {
  name: "hand",
  length: 12,
  async build(stage) {
    stage.className = "";
    const app = await screen(stage, await kept("all"), 1440, 900, [
      [0.3, 3.3, "The student gets a page of their own."],
      [3.7, 6.7, "One file. It works offline, with the keyboard alone."],
      [8, 11.7, "And the Word file gets the same fixes."],
    ]);
    (await until(() => button(app, /^Finish$/))).click();
    const live = await until(() => app.doc().querySelector<HTMLIFrameElement>("iframe[sandbox]"));
    // That page is sealed, so a copy of it says where its boxes are.
    const { width, height } = live.getBoundingClientRect();
    const twin = add(stage, `<iframe width="${width}" height="${height}"></iframe>`) as HTMLIFrameElement;
    twin.srcdoc = live.srcdoc;
    await until(() => twin.contentDocument?.readyState === "complete" && twin.contentDocument.querySelector("input"));
    // Only the sealed one says that it keeps nothing.
    Object.assign(twin.contentDocument!.querySelector<HTMLElement>("#note")!, { hidden: false, textContent: /This view does not keep your answers[^']*/.exec(live.srcdoc)![0] });
    const boxes = Array.from(twin.contentDocument!.querySelectorAll("input"), (box) => box.getBoundingClientRect()).slice(2, 4);
    twin.remove();
    const inBox = (i: number) => () => {
      const place = middle(app.frame, live, (boxes[i].left + 30) / width, (boxes[i].top + boxes[i].height / 2) / height)!;
      return place;
    };
    const save = button(app, /^Save the Word file/)!;
    const page = live.getBoundingClientRect();
    const question = { x: page.left + width / 2 - 20, y: page.top + boxes[0].top - 90, s: 2.3 };
    const cursor = mouse(stage, { x: 1300, y: 1130 }, [
      { at: 1.1, over: 1, to: inBox(0), click: true },
      { at: 3, over: 0.6, to: inBox(1), click: true },
      { at: 6.2, over: 1.1, to: () => middle(app.frame, save), click: true },
      { at: 8, over: 0.9, to: () => ({ x: 1990, y: 700 }) },
    ]);
    const column = () => {
      const { top, height } = save.parentElement!.getBoundingClientRect();
      return { x: 980, y: top + height / 2 - 14, s: 2.1 }; // so far to the left and up that the window fills the picture, and nothing of the player shows
    };
    return (t) => {
      app.camera(path(t, [[0, { x: 720, y: 330, s: 1.3334 }], [0.7, { x: 720, y: 330, s: 1.3334 }, linear], [2, question], [5.2, { ...question, s: 2.36 }, linear], [6.6, column()], [12, { ...column(), s: 2.16 }, linear]]));
      app.words(t);
      return { ...cursor(t), typed: "23".slice(0, HAND.answers.filter((at) => t >= at).length) };
    };
  },
};
