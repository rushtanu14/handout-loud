// The same question again, in the app's own dark. This time it can be answered.
import { pose, screen, until } from "./app.ts";
import { find, linear, mouse, path, type Scene, type } from "./kit.ts";
import { kept } from "./kept.ts";

/** When the light goes off, and when each letter of the answer is typed. The sounds use these too. */
export const DARK = { off: 1.4, keys: [28.9, 29.6, 30.3] };
const ANSWER = "1.5";
const NEAR = 3.4;
/** The dark page as it is, and closer, with the lines that are read in the middle of the picture. */
const WHOLE = pose(720, 360, 1920 / 1440);
const WORDS = pose(704, 208, 1.4);

export const again: Scene = {
  name: "again",
  length: 33,
  async build(stage) {
    const app = await screen(stage, await kept("all"), 1440, 810, []);
    // On from the scene before: nothing is left to do, and one can try the page with the light off.
    (await until(() => find(app.doc(), "button", /^Finish$/))).click();
    const off = await until(() => find(app.doc(), "button", /^Turn the light off/));
    const title = app.doc().querySelector("#hand-out")!.getBoundingClientRect();
    /** Close to what is left, the button and its sentence. */
    const near = pose(title.left + 176, title.top + 122, NEAR, 15, -11, 1.4);
    const cursor = mouse(stage, { x: 1780, y: 900 }, [
      { at: 0.4, over: 0.8, to: () => app.middle(off), click: true },
    ]);
    const pointer = stage.querySelector<SVGElement>(".arrow")!;
    return (t) => {
      // The lamp goes out with the page. Then the words come to the middle, where they were the first time, and nothing else is left.
      const dialog = app.doc().querySelector("dialog");
      pointer.style.opacity = dialog ? "0" : "1";
      if (dialog) {
        const box = dialog.querySelector("input")?.getBoundingClientRect();
        const answer = box ? pose(box.left + 386, box.top + 4, 2.1) : WORDS;
        app.camera(
          path(t, [
            [0, WHOLE],
            [3.2, WHOLE],
            [7.4, WORDS],
            [24.6, { ...WORDS, s: WORDS.s + 0.04 }, linear],
            [28.4, answer],
            [33, { ...answer, s: answer.s + 0.12 }, linear],
          ]),
          { on: 0 },
        );
      } else app.camera(path(t, [[0, near], [DARK.off + 0.4, { ...near, ry: -7, s: NEAR + 0.12 }, linear]]));
      const typed = ANSWER.slice(0, DARK.keys.filter((at) => t >= at).length);
      const field = app.doc().querySelector<HTMLInputElement>("dialog input");
      if (typed && field) type(field, typed);
      return cursor(t);
    };
  },
};
