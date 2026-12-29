// "Lights off", the light after it and the finish in the installed Chrome: with the keyboard alone, on a phone, without a voice,
// and with the picture truly gone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import type { Locator, Page } from "playwright-core";
import { review, startSpeech } from "../core/listen.ts";
import { readDocx } from "../core/read-docx.ts";
import { fixes } from "../video/teacher.ts";
import type { Step } from "./lib/desk.ts";
import {
  button,
  close,
  finish,
  hasFocus,
  left,
  openFile,
  openSample,
  passesAxe,
  sheet,
  skip,
  start,
  tabTo,
  visit,
} from "./testing.ts";

const PHONE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true };
const DOOR = "This tests your page. It is not what being blind is like.";
const END = "End of the worksheet. Escape turns the light on.";
const QUESTION = "3. Use the steep line in the graph to find the speed of the cart.";
const LINE = "Speed: Question 3, after Speed, edit m slash s";

/** Everything a teacher does to the sample. */
let steps: Step[];
/** Opens the sample as if the teacher came back to it with every spot mended, but for the ones in the lines of `left`. */
async function open(page: Page, ...left: number[]) {
  await openSample(page);
  await page.evaluate(
    (steps) =>
      new Promise<void>((done) => {
        const request = indexedDB.open("handout-loud");
        request.onsuccess = () => {
          const works = request.result.transaction("works", "readwrite").objectStore("works");
          works.getAll().onsuccess = ({ target }) => works.put({ ...(target as IDBRequest).result[0], steps });
          works.transaction.oncomplete = () => done(request.result.close());
        };
      }),
    steps.filter(({ path }) => !left.includes(path[0] + 1)),
  );
  await page.reload();
  await page
    .getByText(left.length ? /\d spots? a blind student would miss/ : /No spots left/)
    .first()
    .waitFor();
}
/** The first line of each question. */
const LINES = [4, 7, 10, 14];
/** Goes to a question, and gives the button that is offered there. */
async function offer(page: Page, question: number) {
  await page.locator(`[data-stop="${LINES[question - 1]}"]`).click();
  return button(page, `Do question ${question} with the light off`);
}
/** Whether its first and its last line can be seen, with nothing over them. */
const inSight = (target: Locator) =>
  target.evaluate((part) => {
    const { left, right, top, bottom } = part.getBoundingClientRect();
    return [top + 3, bottom - 3].every((y) => part.contains(document.elementFromPoint((left + right) / 2, y)));
  });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Lights off" });
/** The words that stand on the black screen. */
const words = (page: Page, text: string) => dialog(page).locator("p[aria-hidden]").getByText(text, { exact: true }).waitFor();
const field = (page: Page, name: string) => dialog(page).getByRole("textbox", { name });
const spoken = (page: Page) => page.evaluate(() => window.spoken);
/** Waits until this is the last thing that was said. */
const says = (page: Page, text: string) => page.waitForFunction((text) => window.spoken.at(-1) === text, text);
/** Types as fast as a person, so there is time to say every letter. */
const type = (page: Page, text: string) => page.keyboard.type(text, { delay: 120 });

describe("lights off", { skip, timeout: 170_000 }, () => {
  before(async () => {
    await start();
    await startSpeech();
    Object.assign(globalThis, { DOMParser }); // the teacher of the film reads the file the way a browser does
    const bytes = readFileSync(new URL("../public/sample.docx", import.meta.url));
    const { blocks } = review(readDocx(bytes));
    const mended = fixes(bytes).map((step): Step => ({
      ...step,
      problem: blocks[step.path[0]].problems.find(({ part }) => "part" in step.fix && step.fix.part === part),
    }));
    steps = [{ path: [], fix: null, boxes: true }, ...mended];
  });
  after(close);

  test("a teacher answers a question by ear, with the keyboard alone, and the picture is gone", () =>
    visit({}, async (page) => {
      await open(page);
      for (let line = 1; line < 10; line++) await page.keyboard.press("ArrowDown");
      await tabTo(button(page, "Do question 3 with the light off"));
      await page.keyboard.press("Enter");
      await dialog(page).getByText(DOOR, { exact: true }).last().waitFor();
      // Nothing but the dark is on the screen, wherever one looks, and nothing in it has a picture or a color.
      const seen = await dialog(page).evaluate((dark) => {
        const outside = [0.02, 0.3, 0.6, 0.98].flatMap((x) =>
          [0.02, 0.3, 0.6, 0.98].filter(
            (y) => !document.elementsFromPoint(innerWidth * x, innerHeight * y)[0]?.closest("dialog") || !dark.checkVisibility(),
          ),
        );
        const parts = [dark, ...dark.querySelectorAll("*")];
        const pictures = parts.filter(
          (part) =>
            /^(?:img|svg|canvas|picture|video|iframe|object)$/i.test(part.tagName) ||
            getComputedStyle(part).backgroundImage !== "none",
        );
        const colors = new Set(
          parts
            .flatMap((part) => [getComputedStyle(part).color, getComputedStyle(part).backgroundColor])
            .filter((color) => {
              const [r, g, b] = color.match(/[\d.]+/g)!.map(Number);
              return Math.max(r, g, b) - Math.min(r, g, b) > 12;
            }),
        );
        return { outside, pictures: pictures.length, colors: [...colors], behind: getComputedStyle(dark).backgroundColor };
      });
      assert.deepEqual(seen, { outside: [], pictures: 0, colors: [], behind: "rgb(0, 0, 0)" });
      await passesAxe(page, "at the door");

      const speed = field(page, "Question 3, after Speed");
      await hasFocus(speed);
      await words(page, "Question 3, after Speed, edit");
      const [door, picture, ...rest] = await spoken(page);
      assert.match(picture, /^graphic, Two straight lines start at 0\./);
      assert.deepEqual([door, ...rest], [DOOR, QUESTION, LINE]);
      await passesAxe(page, "at a box");
      await type(page, "1.5");
      assert.deepEqual((await spoken(page)).slice(4), ["1", "dot", "5"]);
      await page.keyboard.press("Backspace");
      assert.equal((await spoken(page)).at(-1), "5");
      await type(page, "5");

      // Enter in the last box of the question turns the light on. The answer stands in blue in its blank, and beside it.
      await page.keyboard.press("Enter");
      await dialog(page).waitFor({ state: "detached" });
      await hasFocus(page.getByRole("heading", { name: "You answered question 3 without seeing the graph." }));
      await page.locator("ol .pen").getByText("1.5", { exact: true }).waitFor();
      await page.locator("dd").getByText("1.5", { exact: true }).waitFor();
      await passesAxe(page, "when the light is on");
      await button(page, "It can be answered").press("Enter");
      await hasFocus(page.getByRole("heading", { name: "Sample worksheet.docx" }));
      assert.equal(await page.locator(".pen").count(), 0);
    }));

  test("Down and Up change the line, Tab goes through the boxes of the question, and what was typed is still there", () =>
    visit({}, async (page) => {
      await open(page);
      await (await offer(page, 1)).click();
      await page.keyboard.press("ArrowDown"); // nobody has to wait for the first sentence
      const [first, second] = ["Question 1, blank 1 of 2", "Question 1, blank 2 of 2"].map((name) => field(page, name));
      await hasFocus(first);
      await type(page, "2");
      await page.keyboard.press("Tab");
      await hasFocus(second);
      await page.keyboard.press("Shift+Tab");
      await hasFocus(first);
      assert.equal(await first.inputValue(), "2");
      await says(page, "Question 1, blank 1 of 2, after x equals, edit, 2"); // the name, and what is in it
      await page.keyboard.press("Enter");
      await hasFocus(second);
      // After the last box there are only the two buttons.
      for (const name of ["Lights on", "Turn the voice off"]) {
        await page.keyboard.press("Tab");
        await hasFocus(button(page, name));
      }
      // Up leaves the box and reads the line before, which leads back to the first one.
      await page.keyboard.press("ArrowUp");
      await words(
        page,
        "x equals the fraction with numerator negative b plus or minus the square root of b squared minus 4 a c and denominator 2 a",
      );
      await hasFocus(first);
      await page.keyboard.press("ArrowDown");
      await hasFocus(second);
      await page.keyboard.press("ArrowDown"); // out of the question, and on to the next one
      const work = field(page, "Answer to 2.");
      await hasFocus(work);
      await type(page, "10/6");
      await page.keyboard.press("Enter"); // a large box has more than one line
      await type(page, "5/3");
      assert.equal(await work.inputValue(), "10/6\n5/3");
      await page.keyboard.press("ArrowUp"); // from its second line to its first one
      assert.equal(await work.evaluate((box) => box === document.activeElement), true);
      await page.keyboard.press("Escape");
      await page.getByRole("heading", { name: "You filled 2 boxes without seeing the page." }).waitFor();
      assert.deepEqual(await page.locator("dd").allInnerTexts(), ["2", "10/6\n5/3"]);
    }));

  test("the first Tab goes to the first box, at any moment", () =>
    visit({}, async (page) => {
      await open(page);
      const off = await offer(page, 3);
      const speed = field(page, "Question 3, after Speed");
      // A voice that is still at the first sentence.
      await page.evaluate(
        () =>
          (speechSynthesis.speak = (line) => void (window.spoken.push(line.text), line.onstart?.({} as SpeechSynthesisEvent))),
      );
      for (const before of [async () => {}, () => button(page, "Turn the voice off").click()]) {
        await off.press("Enter");
        await dialog(page).getByText(DOOR, { exact: true }).last().waitFor();
        await before();
        await page.keyboard.press("Tab");
        await hasFocus(speed);
        await page.keyboard.press("2");
        assert.equal(await speed.inputValue(), "2");
        await page.keyboard.press("Backspace");
        await page.keyboard.press("Escape");
        await page.locator("dialog").waitFor({ state: "detached" }); // it is closed a moment before it is gone, and a key that comes in between is lost
        await hasFocus(off);
      }
    }));

  test("after the last line the end is said, once", () =>
    visit({}, async (page) => {
      await open(page);
      await (await offer(page, 4)).press("Enter");
      await hasFocus(field(page, "Distance (m) where Time (s) is 1"));
      for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowDown");
      await words(page, END);
      await page.waitForTimeout(300);
      assert.equal((await spoken(page)).filter((said) => said === END).length, 1);
      assert.equal(
        await dialog(page).getByText("Tab goes to the next box.", { exact: false }).filter({ visible: true }).count(),
        0,
      ); // there is none
      await passesAxe(page, "at the end");
      await page.keyboard.press("ArrowUp"); // the keys still arrive, and lead back to the last line and its box
      await hasFocus(field(page, "Distance (m) where Time (s) is 2"));
      await page.keyboard.press("Escape");
      await dialog(page).waitFor({ state: "detached" });
    }));

  test("the light can be turned on at every moment, and then nothing goes on", () =>
    visit({}, async (page) => {
      await open(page);
      const off = await offer(page, 3);
      const moments: [string, () => Promise<unknown>][] = [
        ["at the door", async () => {}],
        ["in a line", () => page.waitForFunction(() => window.spoken.at(-1)!.startsWith("graphic"))],
        ["in a box", () => hasFocus(field(page, "Question 3"))],
        ["on a button", () => tabTo(button(page, "Turn the voice off"))],
      ];
      for (const [name, reach] of moments) {
        for (const leave of [() => page.keyboard.press("Escape"), () => button(page, "Lights on").click()]) {
          await page.evaluate(() => (window.spoken.length = 0));
          await off.press("Enter");
          await page.waitForFunction(() => window.spoken.length > 0);
          await reach();
          await leave();
          await dialog(page).waitFor({ state: "detached" });
          await hasFocus(off); // nothing was typed, so there is nothing to say about it
          const count = (await spoken(page)).length;
          await page.waitForTimeout(300);
          assert.equal((await spoken(page)).length, count, name);
        }
      }
    }));

  test("with the voice off every line waits, and a screen reader finds the words", () =>
    visit({}, async (page) => {
      await open(page);
      await (await offer(page, 3)).press("Enter");
      const speed = field(page, "Question 3, after Speed");
      await hasFocus(speed);
      await tabTo(button(page, "Turn the voice off"));
      await page.keyboard.press("Enter");
      const count = (await spoken(page)).length;
      const live = dialog(page).locator("[aria-live]");
      await page.keyboard.press("ArrowUp");
      await live.filter({ hasText: QUESTION }).waitFor();
      await page.keyboard.press("ArrowUp");
      await live.filter({ hasText: /^graphic, Two straight lines/ }).waitFor();
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(300);
      await words(page, QUESTION); // and there it stays
      await page.keyboard.press("ArrowDown");
      await words(page, LINE);
      await page.keyboard.press("ArrowDown");
      await hasFocus(speed);
      assert.equal(await live.innerText(), ""); // a screen reader names the box by itself
      await type(page, "1.5");
      assert.equal((await spoken(page)).length, count);
      await tabTo(button(page, "Turn the voice on"));
      await page.keyboard.press("Enter");
      await says(page, "Question 3, after Speed, edit, 1.5");
    }));

  test("on a computer without a voice the words still come, one after the other", () =>
    visit(
      {},
      async (page) => {
        await open(page);
        await (await offer(page, 2)).press("Enter");
        await dialog(page).getByText("so the words show without sound").waitFor();
        await page.keyboard.press("ArrowDown");
        await page.waitForFunction(
          () => document.querySelector("dialog p[aria-hidden]")!.firstChild!.textContent === "2. Find the value",
        ); // the others are not there yet
        await field(page, "Answer to 2.").waitFor({ timeout: 40_000 }); // as long as it takes to say the line
        await hasFocus(field(page, "Answer to 2."));
        assert.equal(await button(page, /^Turn the voice/).count(), 0);
      },
      () => Object.defineProperty(window, "speechSynthesis", { value: undefined }),
    ));

  test("on a phone three large buttons are enough, and the box stays in sight above the keyboard", () =>
    visit(PHONE, async (page) => {
      await open(page);
      await (await offer(page, 4)).tap();
      const [before, next, on] = ["Line before", "Next", "Lights on"].map((name) => button(page, name));
      for (const key of [before, next, on]) {
        const { width, height } = (await key.boundingBox())!;
        assert.ok(width >= 100 && height >= 64, `${width} x ${height}`);
      }
      await passesAxe(page, "on a phone");
      const [first, second] = ["Distance (m) where Time (s) is 1", "Distance (m) where Time (s) is 2"].map((name) =>
        field(page, name),
      );
      await first.waitFor();
      await first.tap();
      await page.setViewportSize({ width: 375, height: 430 }); // what a keyboard leaves
      await first.fill("1.5");
      const withName = (box: typeof first) =>
        box.evaluate((box) => {
          const { left, right, top, bottom } = box.getBoundingClientRect();
          const name = box.closest("dialog")!.querySelector("p[aria-hidden]")!.getBoundingClientRect();
          return (
            name.top >= 0 &&
            document.elementFromPoint((left + right) / 2, bottom - 3) === box &&
            top > name.bottom &&
            box.closest("dialog")!.scrollWidth <= innerWidth
          );
        });
      assert.ok(await withName(first));
      await next.tap(); // from the last box of a line to the next line, and to its box
      await hasFocus(second);
      assert.ok(await withName(second));
      await second.fill("3");
      await before.tap();
      await words(
        page,
        "row 3, Time (s), column 1, 1, Distance (m), column 2, Distance (m) where Time (s) is 1, table 1, row 3, edit, multi line",
      );
      await on.tap();
      await hasFocus(page.getByRole("heading", { name: "You answered question 4 without seeing the page." }));
      assert.deepEqual(await page.locator("dd").allInnerTexts(), ["1.5", "3"]);
    }));

  test("on a phone what was done in the dark is in view once the light is on, and so are the words to change", () =>
    visit(PHONE, async (page) => {
      await open(page, 9);
      const words = page.getByLabel("What does the picture show?");
      await page.locator('[data-stop="9"] [data-spot]').tap();
      await words.fill("Two straight lines.");
      await button(page, "Use this description").tap();
      await finish(page);
      await button(page, "Turn the light off and try it").tap();
      await field(page, "Question 3, after Speed").fill("1.5");
      await button(page, "Lights on").tap();
      const said = page.getByRole("heading", { name: "You answered question 3 without seeing the graph." });
      await hasFocus(said);
      await page.waitForTimeout(100); // the list went to its line as well
      assert.ok(await inSight(said));
      await button(page, "Change my words").tap();
      await hasFocus(words);
      assert.equal(await words.inputValue(), "Two straight lines.");
      assert.ok(await inSight(words));
    }));

  for (const width of [1280, 1000, 375]) {
    test(`it is offered in sight of the question at ${width} px`, () =>
      visit({ viewport: { width, height: 800 }, reducedMotion: "reduce" }, async (page) => {
        await open(page);
        assert.ok(await inSight(await offer(page, 3)));
      }));
  }

  test("it is not offered where something is still missing", () =>
    visit({}, async (page) => {
      await open(page, 9); // the picture of question 3
      for (const question of [1, 2, 4]) await (await offer(page, question)).waitFor();
      await (await offer(page, 3)).waitFor({ state: "detached" });
      await finish(page);
      await page.getByText("The screen goes black, and you do question 1 by ear.").waitFor();
    }));

  test("the finish is the student's own page, live, with a receipt for the Word file", () =>
    visit({}, async (page) => {
      await open(page);
      await finish(page);
      await hasFocus(page.getByRole("heading", { name: "No spots left" }));
      await page.getByText("4 questions, 8 boxes on the student's page.").waitFor();
      await passesAxe(page, "the finish");
      const student = page.frameLocator("iframe");
      await student.getByText("This view does not keep your answers.").waitFor();
      await student.getByLabel("Question 3, after Speed").fill("1.5");
      await student.getByRole("button", { name: "Get my answers ready" }).click();
      assert.match(await student.getByLabel("Your answers as text").inputValue(), /Question 3: 1\.5/);

      const [word] = await Promise.all([page.waitForEvent("download"), button(page, "Save the Word file").click()]);
      assert.equal(word.suggestedFilename(), "Sample worksheet fixed.docx");
      await page
        .getByText(
          "Look in your downloads for Sample worksheet fixed.docx. The new file was read again: 15 of 15 lines match your sheet. Everything you did not fix is as it was.",
        )
        .waitFor();
      const [file] = await Promise.all([page.waitForEvent("download"), button(page, "Save the page for the student").click()]);
      assert.match(file.suggestedFilename(), /^Sample worksheet \d\d-\d\d-\d\d\.html$/);
      assert.equal(readFileSync(await file.path(), "utf8"), await page.locator("iframe").getAttribute("srcdoc"));

      // From here into the dark and back, and only then to the end again.
      await button(page, "Turn the light off and try it").click();
      await hasFocus(field(page, "Question 3, after Speed"));
      await type(page, "2");
      await page.keyboard.press("Enter");
      await button(page, "It can be answered").click();
      await hasFocus(page.getByRole("heading", { name: "No spots left" }));

      // The words can be changed from here as well, and their line is then the one that counts.
      await button(page, "Turn the light off and try it").click();
      await hasFocus(field(page, "Question 3, after Speed"));
      await type(page, "2");
      await page.keyboard.press("Enter");
      await button(page, "Change my words").click();
      await page.locator('[data-stop="9"][aria-current]').waitFor();
      await hasFocus(page.getByLabel("What does the picture show?"));
    }));

  test("on the finish every answer box counts as given, so an answer from the dark stands on the sheet", () =>
    visit({}, async (page) => {
      await openFile(page, "Rocks.docx", sheet("Rocks", "1. What is a rock?", "2. What is a mineral?"));
      await left(page, 2).waitFor(); // nobody presses the button for the boxes
      const yellow = page.locator("[role=slider] .domes");
      assert.equal(await yellow.count(), 2);
      await finish(page);
      await left(page, 0).waitFor();
      assert.equal(await yellow.count(), 0);
      await button(page, "Turn the light off and try it").click();
      await dialog(page).getByRole("textbox").fill("A stone.");
      await button(page, "Lights on").click();
      await page.locator('[data-stop="2"][aria-current] .pen', { hasText: "A stone." }).waitFor();
      await button(page, "It can be answered").click();
      await button(page, "Back to the sheet").click();
      await left(page, 2).waitFor();
    }));

  test("the second half of a double click on Finish saves nothing", () =>
    visit({}, async (page) => {
      const saved: string[] = [];
      page.on("download", (file) => saved.push(file.suggestedFilename().replace(/^.*\./, "")));
      await open(page);
      await finish(page);
      const { x, y } = (await button(page, "Save the page for the student").boundingBox())!;
      await page.mouse.click(x + 9, y + 9); // at once, wherever the button comes up
      await Promise.all([
        page.waitForEvent("download", (file) => file.suggestedFilename().endsWith(".docx")),
        button(page, "Save the Word file").click(),
      ]);
      assert.deepEqual(saved, ["docx"]);
    }));

  test("the finish says what is still missing, with the way there", () =>
    visit({}, async (page) => {
      await open(page, 9, 10);
      await finish(page);
      await hasFocus(page.getByRole("heading", { name: "3 spots left" }));
      assert.deepEqual(await page.locator("#hand-out + ul button").allInnerTexts(), ["Line 9", "Line 10", "Line 10"]);
      await button(page, "Line 9").click();
      await hasFocus(page.getByLabel("What does the picture show?"));
    }));
});
