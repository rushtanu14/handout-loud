import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { problems } from "../../core/listen.ts";
import { image, makeDocx, p, run } from "../../core/sample.ts";
import { writeDocx } from "../../core/write-docx.ts";
import type { Kept, Step } from "./desk.ts";

Object.assign(globalThis, { DOMParser });
const { earlier, linesOf, readDocx, ready, refit, UPDATED, withNoBox, withSteps } = await import("./engine.ts");
await ready;

const PICTURE = p(image(1, "Picture 1", 4, 3));
const docx = (...lines: string[]) => makeDocx(lines.map((line) => (line === PICTURE ? line : p(run(line)))).join(""));

/** A kept worksheet in which these lines were left as they are, and something was typed at `typed` and not used. */
function kept(id: string, lines: string[], done: number[] = [], typed: number[] = []): Kept {
  const bytes = docx(...lines);
  const worksheet = readDocx(bytes);
  const steps = done.map((i) => ({ path: [i] as [number], fix: null, problem: problems(worksheet.blocks[i])[0] }));
  return {
    id,
    name: "Homework.docx",
    at: 1,
    lines: linesOf(worksheet),
    steps,
    drafts: new Map(typed.map((i) => [`${i} needs-colour  red line`, { text: `Typed at ${lines[i]}` }])),
    bytes,
  };
}
const open = (lines: string[], ...others: Kept[]) => earlier(readDocx(docx(...lines)), others);

const CELLS = ["Use the red line.", PICTURE, "Name three parts of a cell.", "Look at the graph on the right."];
const RIVERS = ["Use the blue line.", "Where does the Danube end?", "Look at the map on the left."];

test("a file that was open before gets its place and its fixes back, at the lines where they are now", () => {
  const before = kept("cells", CELLS, [0, 3], [0]);
  assert.deepEqual(open(CELLS, before), {
    id: "cells",
    steps: before.steps,
    drafts: before.drafts,
    note: "You had this file open before. Everything you did is put back.",
  });
  const longer = open(["New first line.", ...CELLS], before)!;
  assert.deepEqual(
    [longer.id, longer.steps.map(({ path }) => path), [...longer.drafts]],
    ["cells", [[1], [4]], [["1 needs-colour  red line", { text: "Typed at Use the red line." }]]],
  );
  assert.equal(
    longer.note,
    "You had a file with this name open before. Most lines are the same, so this one takes its place on the start page. Everything you did is put back.",
  );
  assert.deepEqual(open(CELLS, kept("cells", CELLS)), { id: "cells", steps: [], drafts: new Map(), note: "" });
  assert.equal(
    open(["New first line.", ...CELLS], kept("cells", CELLS))!.note,
    "You had a file with this name open before. Most lines are the same, so this one takes its place on the start page.",
  );
  assert.equal(open(CELLS), undefined);
});

test("a file never takes the place of one whose work would be lost by that", () => {
  const before = kept("cells", CELLS, [0, 3]);
  const corrected = open(CELLS.with(3, "Look at the graph below."), before)!;
  assert.deepEqual([corrected.id, corrected.steps.length], ["", 1]);
  assert.equal(
    corrected.note,
    "You had a file with this name open before. 1 of the 2 things you did are put back. The other lines, or the lines around them, have changed. The earlier file is still on the start page, as you left it.",
  );
  assert.equal(open(CELLS.with(0, "Use the steep line."), kept("cells", CELLS, [], [0]))!.id, ""); // words that were typed and not used yet count too
  // Another worksheet that only has the same name, also when nothing was done to the first one.
  for (const other of [before, kept("cells", CELLS)])
    assert.deepEqual(open(RIVERS, other), {
      id: "",
      steps: [],
      drafts: new Map(),
      note: "You had a file with this name open before. The earlier file is still on the start page, as you left it.",
    });
  const shared = open(["Use the red line.", ...RIVERS], kept("cells", CELLS, [0]))!;
  assert.deepEqual([shared.id, shared.steps.length], ["", 1]);
  // Two worksheets made from one template, when only lines that both have were worked on.
  const ticket = (...questions: string[]) => [
    "Exit ticket",
    "Use the red line.",
    "Answer in full sentences.",
    ...questions,
    "How sure are you?",
    "Hand this in.",
  ];
  const next = open(
    ticket("Why did Rome fall?", "Name two rulers."),
    kept("last week", ticket("What do plants need?", "Name two parts of a leaf."), [1]),
  )!;
  assert.deepEqual([next.id, next.steps.length], ["", 1]);
  assert.equal(
    next.note,
    "You had a file with this name open before. Everything you did is put back. The earlier file is still on the start page, as you left it.",
  );
  // One that this browser does not keep has no place, and is not on the start page.
  assert.equal(
    open(CELLS.with(3, "Look at the graph below."), { ...before, id: "" })!.note,
    "You had a file with this name open before. 1 of the 2 things you did are put back. The other lines, or the lines around them, have changed.",
  );
});

test("the yes to the answer boxes belongs to no line, and comes back as long as there are lines that did", () => {
  const { steps, ...before } = kept("cells", CELLS, [0]);
  const agreed = { ...before, steps: [{ path: [], fix: null, boxes: true } satisfies Step, ...steps] };
  assert.deepEqual(
    open(["New first line.", ...CELLS], agreed)!.steps.map(({ path, boxes }) => [path, boxes]),
    [
      [[], true],
      [[1], undefined],
    ],
  );
  assert.deepEqual(open(RIVERS, agreed)!.steps, []);
});

test("the Word file that was saved here is known again under the old name", () => {
  const before = kept("cells", CELLS, [3]);
  const fixes: Step[] = [
    { path: [0], fix: { kind: "reword", part: 0, text: "Use the steep line." } },
    { path: [1], fix: { kind: "describe", part: 0, text: "A cell." } },
  ];
  for (const fix of fixes) {
    const steps = [...before.steps, fix];
    const { id, steps: back, note } = earlier(readDocx(writeDocx(before.bytes, steps).bytes), [{ ...before, steps }])!;
    assert.deepEqual([id, back.map(({ path }) => path)], ["", [[3]]]);
    assert.equal(
      note,
      "You had a file with this name open before. The fixes you saved are already in this one. The earlier file is still on the start page, as you left it.",
    );
  }
});

test("of several files with one name, the one with the same lines counts", () => {
  const [cells, longer, rivers] = [
    kept("cells", CELLS, [0]),
    kept("longer", [...CELLS, "One more line."], [3]),
    kept("rivers", RIVERS, [2]),
  ];
  for (const others of [
    [cells, longer, rivers],
    [rivers, longer, cells],
  ]) {
    assert.equal(open(CELLS, ...others)!.id, "cells");
    assert.equal(open([...CELLS, "One more line."], ...others)!.id, "longer");
    assert.equal(open(RIVERS, ...others)!.id, "rivers");
  }
  const broken = { ...kept("broken", CELLS), bytes: new Uint8Array([1, 2, 3]) }; // one that a later version cannot read any more
  assert.equal(open(CELLS, broken), undefined);
  assert.equal(open(CELLS, broken, cells)!.id, "cells");
});

test("after an update that reads some lines in another way, only what was done there is gone, and no fix lands on a wrong line", () => {
  const before = kept("cells", CELLS, [0, 3], [0]);
  const sizes = before.lines.split(" ");
  const after = (...lines: string[]) => refit(readDocx(before.bytes), { ...before, lines: lines.join(" ") });
  const { steps, drafts } = before;
  assert.deepEqual(after(...sizes), { steps, drafts, note: undefined });
  assert.deepEqual(after(...sizes.with(3, "7")), { steps: [steps[0]], drafts, note: UPDATED });
  assert.deepEqual(after(...sizes.with(0, "7")), { steps: [steps[1]], drafts: new Map(), note: UPDATED });
  // Lines may have moved when there are more or fewer of them, or when most look different.
  for (const lines of [sizes.slice(1), [...sizes, "7"], [sizes[0], "7", "7", "7"]])
    assert.deepEqual(after(...lines), { steps: [], drafts: new Map(), note: UPDATED });
  const wrong: Step[] = [{ path: [0], fix: { kind: "describe", part: 4, text: "There is no picture here." } }];
  assert.throws(() => withSteps(readDocx(before.bytes), wrong));
  assert.deepEqual(refit(readDocx(before.bytes), { ...before, steps: wrong }), { steps: [], drafts: new Map(), note: UPDATED });

  // An update that finds out more about each line changes nothing about the fixes. The first version noted all it knew of a line.
  const sample = readDocx(new Uint8Array(readFileSync(new URL("../../public/sample.docx", import.meta.url))));
  const first = sample.blocks
    .map((block) => JSON.stringify(block, (key, value) => (key === "src" || key === "space" ? undefined : value)).length)
    .join(" "); // it knew nothing of empty lines
  const later = JSON.parse(JSON.stringify(sample), (_, value) =>
    value?.type || value?.kind ? { ...value, caps: false } : value,
  );
  const work = { ...before, steps: sample.blocks.map((_, i): Step => ({ path: [i], fix: null })), drafts: new Map() };
  for (const lines of [linesOf(sample), first])
    for (const worksheet of [sample, later])
      assert.deepEqual(refit(worksheet, { ...work, lines }), { steps: work.steps, drafts: work.drafts, note: undefined });

  // The same file from the disk gets its place, with what is left. A corrected one leaves the earlier one as it was.
  const read = { ...before, lines: sizes.with(3, "7").join(" ") };
  assert.deepEqual(open(CELLS, read), { id: "cells", steps: [steps[0]], drafts, note: UPDATED });
  assert.match(
    open(CELLS.with(0, "Use the steep line."), read)!.note,
    /^You had a file with this name open before\. The earlier file is still on the start page/,
  );
});

test("a box that was set by hand stays, whether choices or parts was answered before it or after", () => {
  const worksheet = readDocx(docx("1. Look at the graph.", "a) the slope", "b) the height"));
  const box = (line: number, lines: 0 | 1 | 3): Step => ({ path: [line], fix: { kind: "answer-space", lines } });
  const answers = (...steps: Step[]) => withSteps(worksheet, steps).blocks.map((block) => block.answer);
  for (const [are, rules] of [
    ["parts", [1, 1]],
    ["choices", [undefined, 1]],
  ] as const) {
    const letters: Step = { path: [0], fix: { kind: "letters", are } };
    assert.deepEqual(answers(letters).slice(1), rules);
    for (const steps of [
      [box(1, 3), box(2, 0), letters],
      [letters, box(1, 3), box(2, 0)],
    ])
      assert.deepEqual(answers(...steps).slice(1), [3, 0], are);
  }
});

test("lines that the teacher said need no box are known again, tables too, and one whose box was taken away is not among them", () => {
  const lines = ["1. What is iron?", "Hypothesis:", "Bonus: Shade 3/4 of the circle.", "Iron is a metal."];
  const worksheet = readDocx(docx(...lines));
  const none = (line: number): Step => ({ path: [line], fix: { kind: "answer-space", lines: 0 } });
  const [asked, ...listed] = [0, 1, 2].map(none);
  assert.deepEqual(withNoBox(worksheet, []), []);
  assert.deepEqual(withNoBox(worksheet, [asked]), []);
  assert.deepEqual(withNoBox(worksheet, [asked, ...listed, none(3)]), listed);
  const rows = ["Main idea:", "Detail 1:"].map((text) => `<w:tr><w:tc>${p(run(text))}</w:tc></w:tr>`);
  const table = readDocx(makeDocx(`<w:tbl>${rows.join("")}</w:tbl>`));
  assert.deepEqual(withNoBox(table, [none(0)]), [none(0)]);
});
