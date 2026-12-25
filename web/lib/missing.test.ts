import assert from "node:assert/strict";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { boxesOf } from "../../core/boxes.ts";
import { groupsOf } from "../../core/groups.ts";
import { review } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import { makeDocx, p, run } from "../../core/sample.ts";
import type { Worksheet } from "../../core/types.ts";
import type { Step } from "./desk.ts";
import { ready, withSteps } from "./engine.ts";
import { keyOf, listen } from "./heard.ts";
import { spotsIn } from "./line.ts";
import { inCopyToo, missingIn } from "./missing.ts";

before(() => ready);

const read = (body?: string) => readDocx(makeDocx(body), DOMParser as never);
const lines = (...texts: string[]) => read(texts.map((text) => p(run(text))).join(""));
const heading = (text: string) => p(run(text), '<w:pStyle w:val="Heading1"/>');
const table = (...rows: string[][]) =>
  `<w:tbl>${rows.map((row) => `<w:tr>${row.map((text) => `<w:tc>${p(text && run(text))}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
const missing = (worksheet: Worksheet, ...steps: Step[]) => {
  const sheet = withSteps(worksheet, steps);
  return missingIn(sheet, review(sheet), steps);
};
/** "2 no-box", or only "no-place" for what is in no line. */
const list = (worksheet: Worksheet, ...steps: Step[]) =>
  missing(worksheet, ...steps).missing.map(({ line, problem }) => `${line < 0 ? "" : `${line + 1} `}${problem.code}`);
const box = (path: number[], lines: 0 | 1 | 3 | null): Step => ({ path, fix: { kind: "answer-space", lines } });

test("what could not be read is missing, and what Word hides is only a note", () => {
  const sheet = {
    ...lines("1. Write 3/4 as a decimal: ____"),
    lost: ["drop-down choices: mitosis, meiosis", "symbol F0D4 in font Webdings"],
    elsewhere: [
      ["hidden text", "0.75"],
      ["white text", "three quarters"],
      ["header", "Period 3, in the file's hidden text: 2"],
      ["footer", "Page 1"],
    ] as [string, string][],
  };
  assert.deepEqual(list(sheet), ["not-read", "not-read", "outside-page", "outside-page"]);
  assert.deepEqual(
    missing(sheet).notes.map(({ found }) => found),
    ["0.75", "three quarters"],
  );
});

test("a sheet with no place to answer is one spot, until any line has a box or the teacher says that they only read it", () => {
  const report = read(["Hypothesis", "Materials", "Results"].map(heading).join(""));
  assert.deepEqual(list(report), ["no-place"]);
  assert.deepEqual(list(report, box([1], 3)), []);
  const { problem } = missing(report).missing[0];
  const only: Step = { path: [], fix: null, problem };
  assert.deepEqual([list(report, only), missing(report, only).asIs.map(({ problem }) => problem.code)], [[], ["no-place"]]);
  // The lines in it that ask something are not listed one by one, before there is a box somewhere.
  const orders = lines("4. Open the valve.", "5. Close the valve.");
  assert.deepEqual([list(orders), list(orders, only), list(orders, only, box([0], 1))], [["no-place"], [], ["2 no-box"]]);
  // A cell counts like a line. The line for the name does not, and neither do cells where the teacher wants no boxes.
  assert.deepEqual(list(lines("Name: ________ Date: ________", "Rivers run to the sea.")), ["no-place"]);
  const model = read(table(["Definition", "Facts"], ["Examples", "Other"]));
  assert.deepEqual([list(model), list(model, box([0, 1, 0, 0], 1))], [["no-place"], []]);
  const week = read(p(run("Our week")) + table(["Mon", "Tue"], ["Gym", ""], ["", "Art"]));
  assert.deepEqual([list(week), list(week, box([1], null))], [[], ["no-place"]]);
});

test("a line that asks something and has no box is missing, also when its box was taken away with the blank under it", () => {
  const picture = "4. Look at the red line in the graph.";
  assert.deepEqual(list(lines(picture, "5. What is iron? ____")), ["1 needs-colour", "1 no-box"]);
  assert.deepEqual(list(lines(picture, "5. What is iron? ____"), box([0], 0)), ["1 needs-colour"]);
  const apart = lines("1. What is iron?", "____", "2. What is rust? ____");
  assert.deepEqual([list(apart), list(apart, box([1], null)), list(apart, box([2], null))], [[], ["1 no-box"], []]);
});

test("in other words a line still asks for what it asked, until the teacher gives it a box or wants none", () => {
  const sheet = lines("Draw an array.", "2. What is iron? ____");
  const { problem } = missing(sheet).missing[0];
  const reworded: Step = { path: [0], fix: { kind: "reword", part: 0, text: "Type how an array looks." }, problem };
  assert.deepEqual(
    [list(sheet), list(sheet, reworded), list(sheet, reworded, box([0], 3)), list(sheet, reworded, box([0], 0))],
    [["1 needs-pen", "1 no-box"], ["1 no-box"], [], []],
  );
});

test("a dash that the teacher left as it is stays left when the one before it is mended", () => {
  const sheet = lines("8 - 3 = ____    9 - 4 = ____    7 - 2 = ____");
  const [first, second, third] = missing(sheet).missing.map(({ problem }) => problem);
  const { missing: left, asIs } = missing(
    sheet,
    { path: [0], fix: null, problem: second },
    { path: [0], fix: { kind: "minus", part: first.part!, from: first.from! }, problem: first },
  );
  assert.deepEqual(
    [left, asIs].map((all) => all.map(({ problem }) => problem.part)),
    [[third.part], [second.part]],
  );
});

test("every thing in the list has one place on the sheet, and one press leaves what the teacher has to do", () => {
  // In the second one "b) go" looks like an order and gets no box, and the third has no place to answer.
  for (const [sheet, all, left] of [
    [read(), 6, 4],
    [lines("1. What is the past tense?", "a) run", "b) go", "c) see"), 2, 2],
    [lines("Use the red line."), 2, 2],
  ] as const) {
    const boxes = boxesOf(sheet.blocks);
    const { missing: found } = missing(sheet);
    assert.equal(found.length, all);
    const problems = (line: number) => found.flatMap((one) => (one.line === line ? [one.problem] : []));
    const spots = [false, true].map((given) =>
      sheet.blocks
        .flatMap((block, i) => spotsIn(listen(i, block, problems(i), boxes, given)))
        .flatMap(({ key, problem }) => (problem ? [key] : [])),
    );
    for (const keys of spots)
      assert.deepEqual(
        [...problems(-1).map((problem) => keyOf(-1, problem)), ...keys].sort(),
        found.map(({ line, problem }) => keyOf(line, problem)).sort(),
      );
    const press = groupsOf(sheet, boxes).sure.flatMap(({ spots }) =>
      spots.flatMap(({ path, problem, fix }) => (fix ? [{ path, problem, fix }] : [])),
    );
    assert.equal(missing(sheet, ...press).missing.length, left);
  }
});

test("the teacher is told once what the Word copy still holds", () => {
  const sheet = lines("Why?");
  const hidden: [string, string][] = [
    ["header", "Period 3"],
    ["hidden text", "42"],
  ];
  assert.equal(inCopyToo({ ...sheet, elsewhere: hidden.slice(0, 1) }), "");
  assert.equal(inCopyToo({ ...sheet, elsewhere: hidden }), " The hidden words in your file are in the copy too.");
  assert.equal(
    inCopyToo({ ...sheet, elsewhere: hidden, keeps: ["comments", "tracked changes"] }),
    " The comments, tracked changes, and hidden words in your file are in the copy too.",
  );
});
