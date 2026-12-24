import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { boxesOf } from "../../../core/boxes.ts";
import { review, startSpeech } from "../../../core/listen.ts";
import { readDocx } from "../../../core/read-docx.ts";
import { listen } from "../../lib/heard.ts";
import { endOf, HEARD, reach } from "./line.ts";

before(() => startSpeech());

test("the start page plays the line that the engine reads from the sample", () => {
  const sheet = readDocx(new Uint8Array(readFileSync("public/sample.docx")), DOMParser as never);
  const boxes = boxesOf(sheet.blocks);
  const lines = review(sheet).blocks.flatMap(({ block, problems }, i) => listen(i, block, problems.filter(({ code }) => code !== "blank"), boxes, false));
  const line = lines.find(({ pieces }) => pieces[0].text.startsWith("Speed"))!;
  const bare = (pieces: typeof HEARD) => pieces.map(({ text, spot }) => [text, !!spot]);
  assert.deepEqual(bare(line.pieces), bare(HEARD));
});

test("the lamp goes from one end of the line to the other, past the blank", () => {
  assert.deepEqual([-1, 0, 7, 9, 15].map(endOf), [undefined, "from", "to", "to", "to"]);
});

test("the lamp follows the pointer over the sheet, and rests on the blank everywhere else", () => {
  const { wide } = JSON.parse(readFileSync(new URL("scene.json", import.meta.url), "utf8"));
  const round = (at: [number, number]) => reach(at, wide).map((n) => Math.round(n * 100) / 100);
  assert.deepEqual(round([0.8, 0.5]), [0.34, -0.22]);
  for (const off of [[0.2, 0.3], [0.5, 1.2], [1.1, 0.5]] as [number, number][]) assert.deepEqual(round(off), [0, 0]);
});
