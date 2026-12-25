// The column in the installed Chrome: what one press does and takes back, and the form that hangs from its strip by a line of
// ink.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Page } from "playwright-core";
import {
  button,
  close,
  hasFocus,
  inSight,
  openFile,
  openNext,
  openSample,
  PICTURE,
  sheet,
  skip,
  start,
  strip,
  visit,
} from "./testing.ts";

/** The number on top and the strips on the page say the same. */
async function stands(page: Page, count: number) {
  await page
    .getByRole("heading", { name: count ? `${count} spot${count === 1 ? "" : "s"} a blind student would miss` : "No spots left" })
    .waitFor();
  await page.waitForFunction((count) => document.querySelectorAll("[data-spot]").length === count, count);
}
const title = (page: Page) => page.locator("#standing");
const tick = (page: Page, name: string) => page.getByRole("checkbox", { name });
const yours = (page: Page) => page.getByRole("region", { name: "Only you can do these" });

describe("the column in Chrome", { skip, concurrency: 3, timeout: 110_000 }, () => {
  before(start);
  after(close);

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 375, height: 812 },
  ]) {
    test(`what was done is in sight, with the way on and the way back, at ${viewport.width} px`, () =>
      visit({ viewport, reducedMotion: "reduce" }, async (page) => {
        await openSample(page);
        await stands(page, 14);
        assert.ok(await inSight(title(page)));
        await openNext(page);
        const field = page.getByLabel("What does the picture show?");
        await hasFocus(field);
        assert.ok((await inSight(field)) && (await inSight(page.getByText("Say what the picture shows, not the answer."))));
        await field.fill("A graph.");
        await button(page, "Use this description").click();
        await stands(page, 13);
        await hasFocus(button(page, "Next spot"));
        assert.ok(await inSight(page.getByText('Fixed. The student now hears "graphic, A graph."', { exact: true })));

        await button(page, "Do these 10").click();
        await stands(page, 3);
        await hasFocus(button(page, "Next spot"));
        assert.ok((await inSight(title(page))) && (await inSight(page.getByText("10 done.", { exact: true }))));
        await page.getByRole("button", { name: "Undo", exact: true }).click();
        await stands(page, 13);
        await hasFocus(title(page));
        assert.ok(await inSight(title(page)));
        assert.equal(await page.locator("form").count(), 0); // nothing was asked, so nothing opens
      }));
  }

  test("only what has a tick is done", () =>
    visit({}, async (page) => {
      await openSample(page);
      await tick(page, "8 answer boxes").uncheck();
      await button(page, "Do these 2").click();
      await stands(page, 12);
      assert.equal(await button(page, /^Do th/).count(), 0);
      await tick(page, "8 answer boxes").check();
      await button(page, "Do these 8").click();
      await stands(page, 4);
      assert.equal(await page.getByRole("checkbox").count(), 0);
    }));

  test("a press on the words reads what is heard now, and then what will be heard", () =>
    visit({}, async (page) => {
      await openSample(page);
      await button(page, /^Play Now "Part B/).click();
      await page.waitForFunction(() => window.spoken.length === 2);
      assert.deepEqual(await page.evaluate(() => window.spoken), [
        "Part B: Reading a graph",
        "heading level 2, Part B: Reading a graph",
      ]);
    }));

  test("a form hangs from its strip, and Tab goes from the strip through the form to the next one", () =>
    visit({ reducedMotion: "reduce" }, async (page) => {
      await openSample(page);
      await stands(page, 14);
      for (const one of await page.locator("[data-spot]").all()) {
        await one.click();
        await page.locator(".hung").waitFor();
        const wrong = await one.evaluate((button) => {
          const [sheet, strip, ink, form] = [
            button.closest("ol")!.parentElement!,
            [button, ...button.querySelectorAll(".strip")].at(-1)!,
            document.querySelector(".ink-line")!,
            document.querySelector(".hung")!,
          ].map((part) => part.getBoundingClientRect());
          const close = (a: number, b: number) => Math.abs(a - b) <= 1;
          return Object.entries({
            "the line starts at the strip": close(ink.left, strip.right) && ink.top > strip.top && ink.top < strip.bottom + 2,
            "the line ends where the form starts":
              close(ink.right, sheet.right) && close(form.left, sheet.right) && ink.top === form.top,
            "the form is in the window": form.right <= innerWidth,
          }).filter(([, right]) => !right);
        });
        assert.deepEqual(wrong, [], (await one.getAttribute("aria-label"))!);
        assert.ok(await inSight(button(page, "Close")));
        assert.equal(await title(page).isVisible(), false); // the form has its place to itself
        await button(page, "Close").click();
        await hasFocus(one);
        await title(page).waitFor();
      }

      await strip(page, "red line").press("Enter");
      await hasFocus(page.getByLabel("Say it without color"));
      for (const next of [
        button(page, "Use these words"),
        button(page, "Leave it as it is"),
        strip(page, "graph on the right"),
      ]) {
        await page.keyboard.press("Tab");
        await hasFocus(next);
      }
    }));

  for (const width of [1024, 1176]) {
    test(`from 1024 px the column stands beside the whole sheet, at ${width} px`, () =>
      visit({ viewport: { width, height: 768 }, reducedMotion: "reduce" }, async (page) => {
        await openSample(page);
        await stands(page, 14);
        const [sheet, column] = await page.evaluate(() =>
          [".sheet", ".column:not([hidden])"]
            .map((part) => document.querySelector(part)!.getBoundingClientRect())
            .map(({ left, right }) => ({ left, right })),
        );
        assert.ok(sheet.left > 0 && sheet.right < column.left, JSON.stringify([sheet, column]));
      }));
  }

  for (const viewport of [
    { width: 900, height: 600 },
    { width: 1020, height: 745 },
  ]) {
    test(`where the column lies over the sheet, a strip slides out beside its form, at ${viewport.width} px`, () =>
      visit({ viewport, reducedMotion: "reduce" }, async (page) => {
        await openSample(page);
        await stands(page, 14);
        const left = () => page.locator("ol").evaluate((lines) => lines.getBoundingClientRect().left);
        const atRest = await left();
        for (const one of await page.locator("[data-spot]").all()) {
          await one.evaluate((strip: HTMLElement) => strip.click()); // it may lie under the column
          await page.locator(".column form").waitFor();
          assert.ok(
            await one.evaluate(
              (strip) =>
                strip.getBoundingClientRect().right <
                document.querySelector(".column form")!.closest(".column")!.getBoundingClientRect().left,
            ),
          );
          const field = page.locator(".column form :focus").first();
          await field.waitFor(); // the one for a formula takes a moment
          assert.ok(await inSight(field), (await one.getAttribute("aria-label"))!);
          await button(page, "Close").evaluate((close: HTMLElement) => close.click());
        }
        await page.locator('[data-stop="3"]').click(); // all of this short line is beside the column anyway
        assert.equal(await left(), atRest);
      }));
  }

  test("going to another line closes the form, and what was typed into it is still there", () =>
    visit({ reducedMotion: "reduce" }, async (page) => {
      await openSample(page);
      await openNext(page);
      const field = page.getByLabel("What does the picture show?");
      await field.fill("Two lines ");
      await page.locator('[data-stop="3"]').click();
      await page.locator("form").waitFor({ state: "detached" });
      await title(page).waitFor();
      await strip(page, "Picture with no description, line 9").click();
      assert.equal(await field.inputValue(), "Two lines ");
    }));

  test("the form of a picture shows the question that needs it, and says not to give the answer away", () =>
    visit({}, async (page) => {
      await openSample(page);
      await openNext(page);
      const field = page.getByLabel("What does the picture show?");
      await hasFocus(field);
      assert.deepEqual(await field.evaluate((field) => field.ariaDescribedByElements!.map((part) => part.textContent)), [
        "The question next to it3. Use the red line in the graph on the right to find the speed of the cart.",
        "Say what the picture shows, not the answer. Labels, units and values help.",
      ]);
    }));

  const SUMS = sheet("Add. Show all steps.", "1. 5 + 3 =\t2. 6 + 2 =", "3. 7 + 9 =      4. 8 + 8 =");

  test("problems side by side get their boxes larger, or lose them, with one choice", () =>
    visit({ reducedMotion: "reduce" }, async (page) => {
      await openFile(page, "Sums.docx", SUMS);
      await button(page, "Do these 4").click();
      const boxes = page.locator(".strip.box");
      const heard = (count: number) =>
        assert.doesNotReject(
          page.waitForFunction(
            (count) =>
              document.querySelector("section[aria-label=Listen]")!.textContent!.split("multi line").length === count + 1,
            count,
          ),
        );
      await boxes.nth(3).waitFor();
      await page.locator('[data-stop="2"]').click();
      const size = page.getByLabel("Answer boxes for line 2");
      assert.equal(await size.inputValue(), "1");
      await size.selectOption("Large boxes");
      await heard(2);
      assert.equal(await boxes.count(), 4);
      await size.selectOption("No boxes");
      await boxes.nth(2).waitFor({ state: "detached" });
      await size.selectOption("Small boxes");
      await boxes.nth(3).waitFor();
      await heard(0);
      await stands(page, 0);
    }));

  test("in the list, the size that was chosen for a line stays when its boxes go out and in again", () =>
    visit({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }, async (page) => {
      await openFile(page, "Sums.docx", SUMS);
      const large = page.locator('[data-stop="2"]').getByText(/, edit, multi line$/);
      await page.locator('[data-stop="2"]').click({ position: { x: 4, y: 4 } });
      await button(page, "Do these 4").click();
      await page.getByLabel("Answer boxes for line 2").selectOption("Large boxes");
      await large.nth(1).waitFor();
      await button(page, "Undo").click();
      await stands(page, 4);
      assert.equal(await strip(page, "Blank, not heard").count(), 4); // also those of line 2 wait for the one press
      await button(page, "Do these 4").click();
      await large.nth(1).waitFor();
    }));

  test("what is wrong moves the buttons of a form, and the second half of a double click decides nothing", () =>
    visit({}, async (page) => {
      await openFile(page, "Rivers.docx", sheet("Rivers", PICTURE));
      await strip(page, /Picture with no description/).click();
      await button(page, "Use this description").click();
      const wrong = page.getByRole("alert").filter({ hasText: "Type what the picture shows first." });
      await wrong.waitFor();
      const { x, y } = (await button(page, "It is only decoration").boundingBox())!;
      await page.mouse.click(x + 9, y + 9); // at once, as if it had come up under the pointer
      assert.equal(await wrong.count(), 1);
      await button(page, "It is only decoration").click(); // a moment later it counts
      await wrong.waitFor({ state: "detached" });
    }));

  test("a long pile shows its first rows and the others on request, and every row leads to its own line", () =>
    visit({}, async (page) => {
      await openFile(
        page,
        "Colors.docx",
        sheet(
          ...Array.from({ length: 9 }, (_, i) => `Look at the red line in part ${i + 1}.`),
          "Which part is the longest? ____",
        ),
      );
      await stands(page, 10); // with the box
      const rows = yours(page).getByRole("listitem");
      assert.equal(await rows.count(), 5);
      await page.getByText("The other 4", { exact: true }).click();
      assert.deepEqual(
        await rows.allInnerTexts(),
        Array.from({ length: 9 }, (_, i) => `Needs color to follow\n"red line", line ${i + 1}`),
      );
      await rows.nth(7).click();
      assert.equal(await page.getByLabel("Say it without color").inputValue(), "Look at the red line in part 8.");
      await button(page, "Leave it as it is").click();
      await openNext(page);
      assert.equal(await page.getByLabel("Say it without color").inputValue(), "Look at the red line in part 9."); // from there on, not from the top
    }));

  test("a worksheet with no place to answer is not ready, until the teacher says that they only read it", () =>
    visit({}, async (page) => {
      await openFile(page, "Rivers.docx", sheet("Rivers run to the sea."));
      await stands(page, 1);
      await openNext(page);
      await page.getByRole("heading", { name: "This sheet has no place to answer" }).waitFor();
      await hasFocus(button(page, "They only read it"));
      await page.keyboard.press("Enter");
      await stands(page, 0);
      await hasFocus(button(page, "Finish"));
      await page.keyboard.press("Enter");
      await hasFocus(page.getByRole("heading", { name: "No spots left" }));
      await page.getByText("No boxes. Handout Loud cannot find every spot").waitFor();
    }));

  test("two columns to match: the right one goes under the left one, and taking that back takes back what was done to its lines since", () =>
    visit({ reducedMotion: "reduce" }, async (page) => {
      await openFile(
        page,
        "Units.docx",
        sheet(
          "Match each unit.",
          "____ 1. newton\tA. mass",
          "____ 2. kilogram\tB. force, shown in red",
          "Which one is a unit of force? ____",
        ),
      );
      await stands(page, 5);
      await strip(page, /^newton/).click();
      const straight = page.getByText(
        'The student hears "1. newton A. mass" straight across, as if the two sides belong together.',
      );
      await straight.waitFor();
      await button(page, "Left side first, then the right").click();
      await page.getByText("Fixed. The student hears the left side first, then the right.", { exact: true }).waitFor();
      await stands(page, 4);
      await strip(page, /in red/).click();
      await page.getByLabel("Say it without color").fill("2. kilogram A. mass B. force");
      await button(page, "Use these words").click();
      await stands(page, 3);
      await page.locator("#line-2").click();
      await page.getByText("Line 2 is fixed.", { exact: true }).waitFor();
      await button(page, "Undo the last change to line 2").click();
      await straight.waitFor(); // its form is open again
      await page.keyboard.press("Escape");
      await stands(page, 5);
    }));

  test("after a press the strips sink from the top of the window down, and after a key nothing moves", () =>
    visit({}, async (page) => {
      await openSample(page);
      await stands(page, 14);
      const moving = () =>
        page.evaluate(() => document.getAnimations().map((one) => ((one.effect as KeyframeEffect).target as Element).className));
      const all = () => page.evaluate(() => Promise.allSettled(document.getAnimations().map(({ finished }) => finished)));
      await all(); // the first ones rise when the page opens
      await button(page, "Do these 10").click();
      await page.locator(".sink").first().waitFor({ state: "attached" });
      const waits = await page.locator(".sink").evaluateAll((strips) =>
        strips
          .map((strip) => [strip.getBoundingClientRect().top, parseFloat(getComputedStyle(strip).animationDelay)])
          .sort(([a], [b]) => a - b)
          .map(([, wait]) => wait),
      );
      assert.equal(waits.length, 10);
      assert.deepEqual(
        waits,
        waits.toSorted((a, b) => a - b),
      );
      assert.ok(waits[0] < waits.at(-1)! && waits.at(-1)! <= 0.8);
      await all();
      assert.equal(await page.locator(".sink:visible").count(), 0);

      await button(page, "Undo").press("Enter");
      await stands(page, 14);
      await button(page, "Do these 10").press("Enter");
      await stands(page, 4);
      assert.deepEqual([await page.locator(".sink").count(), await moving()], [0, []]);
      await openNext(page);
      await page.keyboard.press("Escape");
      await strip(page, "red line").press("Enter");
      await page.locator(".hung").waitFor();
      assert.deepEqual(await moving(), []);
    }));
});
