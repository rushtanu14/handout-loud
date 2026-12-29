// How it works, shown with the real file: every part of the zip is a sheet of paper on the desk with what it really holds. One of
// them has the line with the blank. What the voice makes of it stands beside the paper, in the dark, and at the end each part of
// the copy gets its receipt.
import { strFromU8, unzipSync } from "fflate";
import { hear } from "../core/listen.ts";
import { readDocx } from "../core/read-docx.ts";
import { writeDocx } from "../core/write-docx.ts";
import { ready } from "../web/lib/engine.ts";
import { desk, FILE, pose } from "./app.ts";
import { fixes } from "./teacher.ts";
import { add, inOut, linear, look, mix, path, ramp, type Scene } from "./kit.ts";

/** When the three pieces of the line come, and when each part of the copy has been checked. The sounds use these too. */
export const PIECES = [4.4, 5.8, 7.2];
export const CHECKED = Array.from({ length: 8 }, (_, i) => 11 + i * 0.3);
/** From the line back to all the sheets. */
const BACK = 9.9;

/** Everything on this desk is so many times larger than it looks, and the camera that much further away. Close up the letters stay sharp. */
const FINE = 4;
/** A sheet, and how far it is to the next one. */
const [WIDE, DEEP, ACROSS, DOWN] = [300, 388, 346, 436].map((size) => size * FINE);

const code = (text: string) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
/** What is printed on a sheet: the text of the part, or the bytes of a picture. */
const print = (name: string, data: Uint8Array) =>
  /\.png$/.test(name)
    ? Array.from(data.slice(0, 700), (byte) => byte.toString(16).padStart(2, "0")).join(" ")
    : code(strFromU8(data).slice(0, 2100));

export const built: Scene = {
  name: "built",
  length: 15,
  async build(stage) {
    await ready; // the words for equations
    const bytes = new Uint8Array(await (await fetch("/sample.docx")).arrayBuffer());
    const files = Object.entries(unzipSync(bytes));
    const main = "word/document.xml";
    const xml = strFromU8(files.find(([name]) => name === main)![1]);
    const line = readDocx(bytes).blocks.find(
      (b) => b.kind !== "table" && b.parts.some((p) => p.type === "text" && p.text.startsWith("Speed")),
    )!;
    // The runs of that line as they stand in the file, without what is about spaces.
    const runs = xml
      .slice(xml.lastIndexOf("<w:p>", xml.indexOf("Speed:")))
      .match(/<w:r>.*?<\/w:r>/gs)!
      .slice(0, 3)
      .map((run) => run.replace(/<\/?w:r>|<\/?w:rPr>| xml:space="preserve"/g, ""));
    const chosen = files.findIndex(([name]) => name === main);
    // The receipt the app gives with the copy. The part with the text says how many of its lines are right, the others that
    // nothing touched them.
    const { proof, bytes: copied } = writeDocx(bytes, fixes(bytes));
    const fixed = unzipSync(copied)[main];
    const size = (data: Uint8Array) => `${data.length.toLocaleString("en-US")} bytes`;
    // The other parts are checked first, the one with the text last.
    const turn = files.map((_, i) => CHECKED[i === chosen ? files.length - 1 : i < chosen ? i : i - 1]);
    if (files.length !== CHECKED.length || proof.same !== files.length - 1)
      throw new Error("The receipt does not fit this scene any more.");

    const { world, camera, words } = desk(stage, [
      [0.3, 2.6, "A Word file is a zip of small files."],
      [2.8, 6.6, "A TypeScript parser reads it in your browser. No upload."],
      [6.8, 9.9, "Where the voice says nothing, it lays domes."],
      [10.2, 14.7, "The fixes go into a copy, and the copy is read again to check it."],
    ]);
    Object.assign(world.querySelector<HTMLElement>(".wood")!.style, { transformOrigin: "2280px 1650px", scale: String(FINE) });
    const title = add(world, `<p class="file-name" style="font-size:${46 * FINE}px">${FILE}</p>`);
    const parts = files.map(([name, data], i) => ({
      el: add(
        world,
        `<div class="part" style="width:${WIDE}px;height:${DEEP}px"><p>${name.replace(/^(.*\/)/, "$1<br>")}<span>${size(data)}</span></p><pre>${print(name, data)}</pre>${i === chosen ? `<em class="lines">${proof.right} of ${proof.lines} lines match</em>` : `<em>not touched</em>`}</div>`,
      ),
      x: (i % 4) * ACROSS,
      y: Math.floor(i / 4) * DOWN,
      // As sheets lie when somebody deals them out: each a little askew.
      rz: [-2.2, 1.4, 0.6, 2.4, 1.8, -1.5, 2.1, -1.2][i],
    }));
    const table = add(
      world,
      `<div class="pieces" style="left:${parts[chosen].x}px;top:${parts[chosen].y}px">${hear(line)
        .map(
          (sound, i) =>
            `<p><code>${code(runs[i])}</code><b>${sound.silent ? `<i class="strip"></i>` : sound.text.trim()}</b></p>`,
        )
        .join("")}</div>`,
    );
    const pieces = [...table.children] as HTMLElement[];
    const all = pose((3 * ACROSS + WIDE) / 2, 462 * FINE, 1.16 / FINE, 36, 0, -8);
    const near = pose(parts[chosen].x + 222 * FINE, parts[chosen].y + 172 * FINE, 4.1 / FINE, 15, -9, 0.8);
    return (t) => {
      const open = ramp(t, 3.1, 0.8, inOut) - ramp(t, BACK, 0.8, inOut);
      camera(
        path(t, [
          [0, all],
          [3, { ...all, rz: -6.4, s: 1.2 / FINE }, linear],
          [4.3, near],
          [BACK - 0.2, { ...near, ry: -4, s: 4.25 / FINE }, linear],
          [BACK + 1.1, { ...all, y: 392 * FINE, rx: 33, rz: 6, s: 1.08 / FINE }],
          [15, { ...all, y: 388 * FINE, rx: 31, rz: 7.6, s: 1.1 / FINE }, linear],
        ]),
        { at: 960, wide: mix(1.2, 1.12, open), open: mix(0.3, 1, open), bare: mix(1, 0.3, open) },
      );
      title.textContent = t < 7 ? FILE : "The copy";
      title.style.opacity = String(ramp(t, 0.1, 0.5) * (1 - open));
      parts.forEach(({ el, x, y, rz }, i) => {
        // They come out of one stack.
        const here = ramp(t, 0.55 + i * 0.09, 0.9);
        const isMain = i === chosen;
        const checked = ramp(t, turn[i], 0.25) * (1 - ramp(t, turn[i] + 0.25, 0.4));
        look(el, {
          // The two on the right make room for what is heard.
          x: mix(all.x - WIDE / 2, x + (i % 4 > chosen ? 300 * FINE * open : 0), here),
          y: mix(all.y - DEEP / 2 - 20 * FINE, y, here),
          z: 1 + (files.length - i) * (1 - here) * 2 + (isMain ? 34 * open : 0) + 16 * checked + 30 * Math.sin(Math.PI * here),
          rz: mix((i % 3) - 1, isMain ? rz * (1 - open) : rz + (i % 4 > chosen ? 14 * open : 0), here),
        });
        // In the stack only the lowest sheet has a shadow, or eight of them would make a black edge.
        el.style.boxShadow = here < 0.02 && i < files.length - 1 ? "none" : "";
        const [head, text, receipt] = el.children as unknown as HTMLElement[];
        if (isMain && t >= BACK && !el.dataset.copy) {
          // From here on it is the copy that lies there.
          el.dataset.copy = "yes";
          head.querySelector("span")!.textContent = size(fixed);
          text.innerHTML = print(main, fixed);
        }
        text.style.opacity = String(isMain ? 1 - open : 1);
        look(receipt, { s: 1 + 0.5 * (1 - ramp(t, turn[i], 0.3)), rz: isMain ? 0 : -5, o: ramp(t, turn[i], 0.12) });
      });
      table.style.opacity = String(ramp(t, 3.7, 0.3) - ramp(t, BACK - 0.3, 0.3, linear));
      pieces.forEach((piece, i) => {
        const [left, right] = piece.children as unknown as HTMLElement[];
        look(left, { o: ramp(t, PIECES[i] - 0.5, 0.4) });
        look(right, { x: -14 * FINE * (1 - ramp(t, PIECES[i], 0.5)), o: ramp(t, PIECES[i], 0.3) });
      });
      words(t);
    };
  },
};
