// The other chair: the viewer was the student, and is the teacher who made that page now.
import { BOTH, carried, FILE, screen, until } from "./app.ts";
import { add, find, inOut, linear, look, mouse, path, ramp, type Scene } from "./kit.ts";

/** When the lamp crosses the table, and when the file is let go. The sounds use these too. */
export const CHAIR = { lamp: 0.7, drop: 5.2 };

export const chair: Scene = {
  name: "chair",
  length: 9,
  async build(stage) {
    stage.className = "night";
    const app = await screen(stage, "/", 1440, 672, [
      [0.5, 3.5, "Now take the other chair. You made this page."],
      [4, 8.6, "Handout Loud opens the Word file you already have."],
    ]);
    const light = (name: RegExp) => find(app.doc(), "button", name)!;
    await until(() => app.doc().querySelector(".lamp[data-light=loud]"));
    light(/^On paper/).click();
    const carry = await carried(app);
    const file = add(stage, `<div class="file"><i></i>${FILE}</div>`);
    const cursor = mouse(stage, { x: 2060, y: 300 }, [
      { at: 3.5, over: 1.5, to: () => ({ x: 1130, y: 470 }) },
      { at: 6, over: 1.4, to: () => ({ x: 1560, y: 640 }) },
    ]);
    let [isLit, isDropped] = [false, false];
    return (t) => {
      app.camera(
        path(t, [
          // Close to the line on the paper and the same line as it is heard, so the graph stays out of the picture.
          [0, { x: 520, y: 452, s: 2.04 }],
          [2.3, { x: 508, y: 454, s: 2 }, linear],
          [3.6, { x: 720, y: 336, s: 1.334 }],
          [6.3, { x: 720, y: 336, s: 1.334 }, linear],
          [7.9, BOTH],
        ]),
      );
      // The window gets higher meanwhile, so the band at its foot leaves the picture.
      const high = Math.round(672 + 228 * ramp(t, 6.3, 1.6, inOut));
      app.el.style.height = `${high}px`;
      app.frame.height = String(high);
      if (t >= CHAIR.lamp && !isLit) {
        isLit = true;
        light(/^Out loud/).click();
      }
      const at = cursor(t);
      if (t > 3.9 && t < CHAIR.drop) carry("dragover");
      if (t >= CHAIR.drop && !isDropped) {
        isDropped = true;
        carry("drop");
      }
      const falls = ramp(t, CHAIR.drop, 0.25);
      look(file, {
        x: at.x + 14,
        y: at.y + 20 + 30 * falls,
        s: 1 - 0.35 * falls,
        o: t < 3.4 ? 0 : 1 - falls,
        rz: -3 + 3 * ramp(t, 3.5, 1.4),
      });
      app.words(t);
      return at;
    };
  },
};
