// The same question again, in the app's own dark. This time it can be answered.
import { until } from "./app.ts";
import { add, find, look, middle, mouse, openApp, type Scene, type } from "./kit.ts";
import { kept } from "./kept.ts";

/** When the light goes off, and when each letter of the answer is typed. The sounds use these too. */
export const DARK = { off: 1.4, keys: [28.9, 29.6, 30.3] };
const ANSWER = "1.5";
const NEAR = 3.7;

export const again: Scene = {
  name: "again",
  length: 33,
  async build(stage) {
    stage.className = "night";
    const app = await openApp(add(stage, `<div class="fill"></div>`), await kept("question 3"), { width: 1440, height: 810, className: "screen" });
    // Down to the question. What is offered beside the sheet is about the line one is at.
    await until(() => app.doc().querySelector("[data-spot]"));
    const word = () => find(app.doc(), "button", /^Do question 3 with the light off/);
    for (let line = 0; line < 12 && !word(); line++) {
      app.doc().body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    const off = await until(word);
    const { left, top, height } = off.getBoundingClientRect();
    /** Close to the button, so that nobody sees the graph on the sheet beside it. */
    const near = { x: Math.max(1920 - 1440 * NEAR, 110 - left * NEAR), y: 540 - (top + height / 2) * NEAR, s: NEAR };
    const pointer = mouse(stage, { x: 1780, y: 900 }, [
      { at: 0.4, over: 0.8, to: () => middle(app.frame, off), click: true },
      { at: DARK.off + 0.3, over: 0.6, to: () => ({ x: 2100, y: 1200 }) },
    ]);
    return (t) => {
      look(app.el, app.doc().querySelector("dialog") ? { s: 1920 / 1440 } : near);
      const typed = ANSWER.slice(0, DARK.keys.filter((at) => t >= at).length);
      const field = app.doc().querySelector<HTMLInputElement>("dialog input");
      if (typed && field) type(field, typed);
      return pointer(t);
    };
  },
};
