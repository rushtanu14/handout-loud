// How it works, shown with the real file: the zip it is, one line of its text, what the voice makes of it, and the receipt of the
// copy.
import { strFromU8, unzipSync } from "fflate";
import { hear } from "../core/listen.ts";
import { readDocx } from "../core/read-docx.ts";
import { writeDocx } from "../core/write-docx.ts";
import { ready } from "../web/lib/engine.ts";
import { FILE } from "./app.ts";
import { fixes } from "./teacher.ts";
import { add, captions, linear, look, mix, ramp, type Scene } from "./kit.ts";

/** When the three pieces of the line come, and when each part of the copy has been checked. The sounds use these too. */
export const PIECES = [4.4, 5.8, 7.2];
export const CHECKED = Array.from({ length: 8 }, (_, i) => 11 + i * 0.3);
/** From the line back to the list. */
const BACK = 9.9;

const code = (text: string) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

export const built: Scene = {
  name: "built",
  length: 15,
  async build(stage) {
    stage.className = "";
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
    const list = add(
      stage,
      `<ol class="files">${files.map(([name, data]) => `<li><b>${name}</b><span>${data.length.toLocaleString("en-US")} bytes</span></li>`).join("")}</ol>`,
    );
    // The receipt the app gives with the copy. The part with the text says how many of its lines are right, the others that
    // nothing touched them.
    const { proof } = writeDocx(bytes, fixes(bytes));
    const rows = [...list.children] as HTMLElement[];
    rows.forEach((row, i) =>
      add(
        row,
        i === chosen
          ? `<em class="lines">${proof.right} of ${proof.lines} lines say what was fixed</em>`
          : `<em>not touched</em>`,
      ),
    );
    // The other parts are checked first, the one with the text last.
    const turn = rows.map((_, i) => CHECKED[i === chosen ? files.length - 1 : i < chosen ? i : i - 1]);
    if (files.length !== CHECKED.length || proof.same !== files.length - 1)
      throw new Error("The receipt does not fit this scene any more.");
    const title = add(stage, `<p class="file-name">${FILE}</p>`);
    const table = add(
      stage,
      `<div class="pieces">${hear(line)
        .map(
          (sound, i) =>
            `<p><code>${code(runs[i])}</code><b>${sound.silent ? `<i class="strip"></i>` : sound.text.trim()}</b></p>`,
        )
        .join("")}</div>`,
    );
    const pieces = [...table.children] as HTMLElement[];
    const words = captions(stage, [
      [0.3, 3.1, "A Word file is a zip full of text."],
      [3.4, 5.9, "Your browser reads it. Nothing is uploaded."],
      [6.1, 9.8, "Where the file has something and the voice has nothing, it lays domes."],
      [10.2, 14.7, "Every fix goes into a copy, and the copy is read again to check it."],
    ]);
    return (t) => {
      const open = ramp(t, 3.1, 0.8) - ramp(t, BACK, 0.8);
      const away = ramp(t, 3, 0.4, linear) - ramp(t, BACK + 0.3, 0.4, linear);
      title.textContent = t < 8 ? FILE : "The copy";
      look(title, { y: 24 * (1 - ramp(t, 0.1, 0.5)), o: ramp(t, 0.1, 0.4) - away });
      rows.forEach((row, i) => {
        const here = ramp(t, 0.9 + i * 0.09, 0.5);
        const isMain = i === chosen;
        // The one that matters goes up to be the heading.
        look(row, { y: 26 * (1 - here) + (isMain ? mix(0, -i * 78 - 110, open) : 0), o: here * (isMain ? 1 : 1 - away) });
        const [, size, receipt] = row.children as unknown as HTMLElement[];
        look(size, { o: 1 - ramp(t, BACK, 0.3, linear) });
        look(receipt, { x: -26 * (1 - ramp(t, turn[i], 0.45)), o: ramp(t, turn[i], 0.25) });
      });
      look(table, { o: ramp(t, 3.5, 0.3) - ramp(t, BACK - 0.3, 0.3, linear) });
      pieces.forEach((piece, i) => {
        const [left, right] = piece.children as unknown as HTMLElement[];
        look(left, { y: 20 * (1 - ramp(t, PIECES[i] - 0.5, 0.5)), o: ramp(t, PIECES[i] - 0.5, 0.4) });
        look(right, { x: -30 * (1 - ramp(t, PIECES[i], 0.5)), o: ramp(t, PIECES[i], 0.3) });
      });
      words(t);
    };
  },
};
