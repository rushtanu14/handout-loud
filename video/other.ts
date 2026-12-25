// Another subject, on a page that nobody tuned the app to, with something at its end that no student should get.
import { BOTH, QUIZ, screen, until } from "./app.ts";
import { kept } from "./kept.ts";
import { linear, middle, mouse, path, type Scene } from "./kit.ts";

/** When the mark on the answer key is pressed. The sounds use it too. */
export const KEY = 5.5;

export const other: Scene = {
  name: "other",
  length: 9,
  async build(stage) {
    stage.className = "";
    const app = await screen(stage, await kept("nothing", QUIZ), 1440, 1200, [
      [0.3, 4.1, "It was not built around one page. This is a biology quiz."],
      [4.8, 8.8, "It even finds the answer key that was about to go out with it."],
    ]);
    const key = await until(() =>
      [...app.doc().querySelectorAll<HTMLElement>("main ol > li")]
        .find((line) => /^\s*Answer key/.test(line.innerText))
        ?.querySelector<HTMLElement>("button.strip"),
    );
    /** The key in the middle, because the app opens below it what it has to say about it. */
    const foot = { ...BOTH, y: key.getBoundingClientRect().top + 16 };
    const cursor = mouse(stage, { x: 1500, y: 1130 }, [
      { at: KEY - 1.3, over: 1.2, to: () => middle(app.frame, key), click: true },
      { at: KEY + 0.7, over: 0.9, to: () => ({ x: 1010, y: 820 }) },
    ]);
    return (t) => {
      app.camera(
        path(t, [
          [0, BOTH],
          [1.8, { ...BOTH, y: BOTH.y + 12 }, linear],
          [4.3, foot],
          [9, { ...foot, s: BOTH.s + 0.03 }, linear],
        ]),
      );
      app.words(t);
      return cursor(t);
    };
  },
};
