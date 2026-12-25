import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { boxesOf } from "../../../core/boxes.ts";
import { review, startSpeech } from "../../../core/listen.ts";
import { readDocx } from "../../../core/read-docx.ts";
import { listen } from "../../lib/heard.ts";
import { endOf, reach, SAYS } from "./line.ts";

before(() => startSpeech());

test("the start page plays the line that the engine reads from the sample, before and after its blank has a box", () => {
  const sheet = readDocx(new Uint8Array(readFileSync("public/sample.docx")), DOMParser as never);
  const boxes = boxesOf(sheet.blocks);
  const bare = (pieces: typeof SAYS.loud) => pieces.map(({ text, spot, box }) => [text, !!spot, !!box]);
  for (const [says, given] of [
    [SAYS.loud, false],
    [SAYS.fixed, true],
  ] as const) {
    const lines = review(sheet).blocks.flatMap(({ block, problems }, i) =>
      listen(
        i,
        block,
        problems.filter(({ code }) => code !== "blank"),
        boxes,
        given,
      ),
    );
    assert.deepEqual(bare(lines.find(({ pieces }) => pieces[0].text.startsWith("Speed"))!.pieces), bare(says));
  }
});

test("the lamp goes from one end of the line to the other, and rests on the blank only when its box has a name to read", () => {
  assert.deepEqual(
    [-1, 0, 7, 9, 15].map((at) => endOf(at, SAYS.loud)),
    [undefined, "from", "to", "to", "to"],
  );
  assert.deepEqual(
    [0, 7, 30, 38].map((at) => endOf(at, SAYS.fixed)),
    ["from", "blank", "blank", "to"],
  );
});

test("the lamp follows the pointer over the sheet, and rests on the blank everywhere else", () => {
  const places = {
    blank: [0.5, 0.75],
    sheet: [
      [0.75, 0],
      [2, 0.5],
      [1.5, 2],
      [0, 1.5],
    ],
  }; // the sheet's edge runs from the upper right to the lower left
  const at = (x: number, y: number) => reach([x, y], places);
  assert.deepEqual(
    [at(0.75, 0.5), at(0.375, 0.875)],
    [
      [0.25, -0.25],
      [-0.125, 0.125],
    ],
  );
  assert.deepEqual([at(0.25, 0.5), at(0.5, 1.25), at(1.25, 0.5), at(0.75, -0.25)], Array(4).fill([0, 0]));
});
