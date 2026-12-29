// Another subject, on a page that nobody tuned the app to, with something at its end that no student should get. First it lies
// under the lamp like the first one, then it is open in the app.
import { pose, QUIZ, screen, until } from "./app.ts";
import { kept } from "./kept.ts";
import { captions, inOut, linear, mouse, path, ramp, type Scene, table } from "./kit.ts";
import { lampAt } from "./night.ts";
import { paper } from "./paper.ts";

/** When the camera goes from the paper to the app, and when the mark on the answer key is pressed. The sounds use these too. */
export const [CLOSER, KEY] = [4.2, 5.5];

export const other: Scene = {
  name: "other",
  length: 9,
  async build(stage) {
    const app = await screen(stage, await kept("nothing", QUIZ), 1440, 1420, []);
    const key = await until(() =>
      [...app.doc().querySelectorAll<HTMLElement>("main ol > li")]
        .find((line) => /^\s*Answer key/.test(line.innerText))
        ?.querySelector<HTMLElement>("button.strip"),
    );
    const sheet = await paper("quiz");
    const see = table(stage, sheet);
    const words = captions(stage, [
      [0.3, 4, "The same app, another page: a biology quiz."],
      [4.8, 8.8, "It even finds an answer key left on the page."],
    ]);
    const { left, top } = key.getBoundingClientRect();
    const foot = pose(676, top - 60, 1.44, 22, 8, -1.4);
    /** So close that the answers can be read. */
    const close = pose(left + 300, top + 62, 2.7, 15, 9, -1);
    const cursor = mouse(stage, { x: 1500, y: 1130 }, [
      { at: KEY - 1.1, over: 1, to: () => app.middle(key), click: true },
    ]);
    return (t) => {
      see(t, (t) => {
        if (t >= CLOSER) return null;
        const c = path(t, [
          [0, { ex: 14, ey: 17, ez: 46, ax: 24, az: 12, blur: 0.3, wide: 54 }],
          [1.5, { ex: 17, ey: 18, ez: 49, ax: 25, az: 14, blur: 0.3, wide: 58 }, linear],
          [CLOSER, { ex: 58, ey: 104, ez: 170, ax: 58, az: 62, blur: 0.06, wide: 88 }, inOut],
        ]);
        return {
          eye: [c.ex, c.ey, c.ez],
          at: [c.ax, c.az],
          zoom: 1.6,
          blur: c.blur,
          light: lampAt(1, c.ax, c.az, c.wide),
          mats: sheet.mats.map(([, mat], i) => ({ ...mat, up: ramp(t, 0.5 + i * 0.12, 0.7, inOut) })).filter(({ up }) => up),
        };
      });
      app.camera(
        path(Math.max(t, CLOSER), [
          [CLOSER, foot],
          [KEY - 0.2, close],
          [9, { ...close, ry: -5, s: close.s + 0.14 }, linear],
        ]),
        { on: t < CLOSER ? 0 : 1 },
      );
      words(t);
      return cursor(t);
    };
  },
};
