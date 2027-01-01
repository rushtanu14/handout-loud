// Drives the built page in the installed Chrome: from the start page to the two files, and everything about keeping and
// forgetting. The sheet itself is in sheet.test.ts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";
import type { Frame, Locator, Page } from "playwright-core";
import { readDocx } from "../core/read-docx.ts";
import { image, makeDocx, p, run as words } from "../core/sample.ts";
import {
  base,
  button,
  close,
  docx,
  finish,
  hasFocus,
  inSight,
  left,
  openFile,
  openNext,
  openSample,
  PICTURE,
  passesAxe,
  sheet,
  skip,
  start,
  strip,
  tabTo,
  visit,
} from "./testing.ts";

declare global {
  interface Window {
    asked: number;
  }
}

const AREAS = sheet(
  "Areas",
  ...[1, 2, 3].flatMap((n) => [`${n}. Find the area of square ${n}.`, "a) 12 cm", "b) 14 cm"]),
  "4. Open the valve.",
  PICTURE,
);
const goOn = (page: Page) => button(page, "Back to the sheet").click();

async function describePicture(page: Page, text: string) {
  await strip(page, "Picture with no description").first().click();
  await page.getByLabel("What does the picture show?").fill(text);
  await button(page, "Use this description").click();
}

/** Reloads once the last change is kept. That takes the browser a few milliseconds, and only a test is faster. */
async function reload(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((kept) => {
        const request = indexedDB.open("handout-loud");
        request.onsuccess = () => (request.result.transaction("works").objectStore("works").count().onsuccess = () => kept()); // it waits for the ones before it
      }),
  );
  await page.reload();
}

/** The page the student gets, live at the end of the work. */
async function studentPage(page: Page) {
  if (!(await page.locator("iframe").count())) await finish(page);
  const student = (await (await page.locator("iframe").elementHandle())!.contentFrame())!;
  await student.locator("main").waitFor();
  return student;
}

const goBack = (page: Page, name: string) => page.getByRole("link", { name: `Go back to ${name}` });
const keptNames = async (page: Page) => {
  const links = page.getByRole("link", { name: "Go back to" });
  await links.first().waitFor(); // the list comes a moment after the page
  return links.evaluateAll((all) => all.map((link) => link.lastChild!.textContent));
};

/** "Yes" takes no answer in its first moment. This waits for that one to be over, as someone who reads the question does. */
const canAnswer = (page: Page) => button(page, /^Yes, forget/).click({ trial: true });

/**
 * Everything this browser holds for the site, as one text. The page may still be writing, and this waits for that. So it also
 * comes before leaving a page right after a change.
 */
const everything = (page: Page) =>
  page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) =>
        Object.assign(request, { onsuccess: () => resolve(request.result), onerror: () => reject(request.error) }),
      );
    const db = await done(indexedDB.open("handout-loud"));
    const stores = await Promise.all(
      Array.from(db.objectStoreNames, (name) => done(db.transaction(name).objectStore(name).getAll())),
    );
    db.close();
    return JSON.stringify([stores, { ...localStorage }, { ...sessionStorage }], (_, value) =>
      value instanceof Uint8Array ? `a file of ${value.length} bytes` : value instanceof Map ? [...value] : value,
    );
  });

async function saved(page: Page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
  return { name: download.suggestedFilename(), html: readFileSync(await download.path(), "utf8") };
}

describe("in Chrome", { skip, concurrency: 4, timeout: 170_000 }, () => {
  before(start);
  after(close);

  test("from the sample to a finished student page, with the keyboard alone", () =>
    visit({}, async (page) => {
      const { keyboard } = page;
      const answer = await page.goto(base);
      // The page carries the same rules as the server's header, for a host that sends none.
      const own = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
      assert.equal(`${own}; frame-ancestors 'none'`, answer!.headers()["content-security-policy"]);

      await tabTo(button(page, "Play this line"));
      await keyboard.press("Enter");
      await page.waitForFunction(() => window.spoken.length);
      await button(page, "Play this line").waitFor(); // it was read to its end
      assert.deepEqual(await page.evaluate(() => window.spoken), ["Speed: m slash s"]); // nothing for the blank
      const news = page.locator(".lamp-words [aria-live=polite]");
      const lights = [
        ["On paper", 'On paper, this line is "Speed", a blank to fill in, and "m/s".'],
        ["Out loud", 'Out loud, this line is "Speed, m slash s". Nothing is said for the blank.'],
        ["Fixed", 'Fixed, this line is "Speed, Question 3, after Speed, edit, m slash s". The blank is a box with a name now.'],
      ];
      for (const [name, says] of lights) {
        const light = page.getByRole("group", { name: "Show the worksheet" }).getByRole("button", { name });
        await tabTo(light);
        await keyboard.press("Enter");
        await light.and(page.locator("[aria-pressed=true]")).waitFor();
        assert.equal(await news.textContent(), says);
      }
      await tabTo(button(page, "Play this line"), "Shift+Tab");
      await keyboard.press("Enter");
      await page.waitForFunction(() => window.spoken.length === 2);
      assert.equal(await page.evaluate(() => window.spoken[1]), "Speed: Question 3, after Speed, edit m slash s");

      await tabTo(button(page, "Try the sample"), "Shift+Tab");
      await keyboard.press("Enter");
      await hasFocus(page.getByRole("heading", { name: "Sample worksheet.docx" }));
      await tabTo(page.getByRole("checkbox", { name: "1 equation" }));
      await keyboard.press("Space"); // this one by hand
      await tabTo(button(page, "Do these 9"), "Shift+Tab");
      await keyboard.press("Enter");

      const next = async () => {
        await hasFocus(button(page, "Next spot"));
        await keyboard.press("Enter");
      };
      await next();
      await hasFocus(page.getByLabel("What does the picture show?"));
      await keyboard.type("Distance in meters against time in seconds.");
      await keyboard.press("Tab");
      await keyboard.press("Enter");
      await next();
      await hasFocus(page.getByLabel("Say it without color"));
      await keyboard.press("Enter");
      await page.getByRole("alert").filter({ hasText: 'The line still says "red line"' }).waitFor();
      await keyboard.press("ControlOrMeta+a");
      await keyboard.type("Use the steep line in Figure 1 to find the speed of the cart.");
      assert.equal(await page.getByRole("alert").count(), 0);
      await keyboard.press("Enter");
      await next();
      await hasFocus(page.locator("math-field"));
      await keyboard.type("v=d/");
      await keyboard.press("Enter");
      const empty = page.getByRole("alert").filter({ hasText: "This equation has an empty box" });
      await empty.waitFor();
      await page.waitForTimeout(300);
      assert.ok(await empty.isVisible()); // Enter does not count as typing, which would take the reason away
      const formula = page.getByRole("textbox", { name: /^The equation/ });
      assert.equal(
        await formula.evaluate((box) => `${box.ariaInvalid} ${box.ariaDescribedByElements!.at(-1)!.textContent}`),
        "true This equation has an empty box. Fill it in or delete it.",
      );
      await keyboard.type("t");
      await empty.waitFor({ state: "detached" });
      assert.equal(await formula.getAttribute("aria-label"), "The equation: v equals d over t"); // what is there now, not what it started with
      await keyboard.press("Enter");
      await next(); // nothing is left but what had no tick
      await hasFocus(page.locator("math-field")); // it already holds the math from the file
      const { nodes } = await (await page.context().newCDPSession(page)).send("Accessibility.getFullAXTree");
      const names = nodes.flatMap(({ name, description }) => [name?.value, description?.value]);
      assert.ok(names.includes("The equation: x squared minus 5 x plus 6 equals 0"));
      assert.deepEqual(
        names.filter((name) => /</.test(name)),
        [],
      ); // the library would read its own markup out
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish"));
      await page
        .locator("p[role=status]", {
          hasText: /^Fixed\. The student now hears "1\. Use the formula .+" That was the last one\.$/,
        })
        .waitFor();
      await tabTo(button(page, "Undo the last change to line 4"));
      await keyboard.press("Enter");
      await hasFocus(page.locator("math-field"));
      await left(page, 1).waitFor();
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish"));
      await keyboard.press("Enter");
      const ready = page.getByRole("heading", { name: "No spots left" });
      await hasFocus(ready);
      await tabTo(button(page, "Back to the sheet"));
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish")); // where the teacher came from

      await reload(page);
      await left(page, 0).waitFor();
      await page.goto(base); // as if the teacher came back tomorrow
      await tabTo(page.getByRole("link", { name: "Go back to Sample worksheet.docx" }));
      await keyboard.press("Enter");
      await left(page, 0).waitFor();
      await tabTo(button(page, "Finish"));
      await keyboard.press("Enter");
      await hasFocus(ready);
      await tabTo(button(page, "Save the page for the student"));
      const file = await saved(page);
      assert.match(file.name, /^Sample worksheet \d\d-\d\d-\d\d\.html$/); // two downloads never look like the same file
      await page.getByText(`Look in your downloads for ${file.name}, then send that file to the student.`).waitFor();
      for (const part of [
        /<th[ >]/,
        /alt="Distance in meters against time in seconds\."/,
        /the steep line in Figure 1/,
        /<mfrac>/,
        /aria-label="Question 1, blank 2 of 2/,
      ])
        assert.match(file.html, part);
      assert.doesNotMatch(file.html, /_{3}|<(script|link|img)[^>]+(src|href)="http/);

      // The live page comes after the last button, and what is typed into it stays in it.
      const student = await studentPage(page);
      await tabTo(student.locator("main input, main textarea").first());
      await keyboard.type("two");
      await student.getByText("Answered: 1 of 8").first().waitFor();
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      await tabTo(button(page, "Forget this worksheet"), "Shift+Tab");
      await keyboard.press("Enter");
      await hasFocus(button(page, "Yes, forget it"));
      await canAnswer(page);
      await keyboard.press("Enter");
      await hasFocus(page.getByRole("heading", { name: "Hear your Word worksheet" }));
      await page.goto(`${base}/worksheet`);
      await page.getByRole("heading", { name: "No worksheet is open" }).waitFor();
      assert.equal(await page.getByText("Go back to").count(), 0);
    }));

  test("the lamp comes by itself, once both pictures of the table are there, and the fixed page is loaded after them", () =>
    visit({ viewport: { width: 1440, height: 900 } }, async (page) => {
      const asked: string[] = [];
      page.on("request", (request) => asked.push(...(/(paper|loud|fixed)-\d+\.avif/.exec(request.url())?.slice(1) ?? [])));
      const there = () =>
        page
          .locator(".lamp-table img")
          .evaluateAll((pictures) => pictures.map((picture) => (picture as HTMLImageElement).naturalWidth > 0));
      await page.goto(base);
      await page.locator(".lamp[data-light=loud]").waitFor();
      assert.deepEqual((await there()).slice(0, 2), [true, true]);
      await page.locator(".lamp-fixed[data-there]").waitFor();
      assert.deepEqual([await there(), asked.length, asked.at(-1)], [[true, true, true], 3, "fixed"]);
    }));

  test("a press on the sheet opens the sample, and never loses what was fixed in it", () =>
    visit({ viewport: { width: 1440, height: 900 } }, async (page) => {
      const press = async () => {
        await page.locator(".lamp[data-light=loud]").waitFor();
        await page.mouse.click(900, 300);
        await hasFocus(page.getByRole("heading", { name: "Sample worksheet.docx" }));
      };
      await page.goto(base);
      await press();
      await button(page, "Do these 10").click();
      await left(page, 4).first().waitFor();
      await page.goBack();
      await button(page, "Try the sample from the start").waitFor();
      await press();
      await left(page, 4).first().waitFor();
    }));

  test("a press while the script is still loading counts, and never loses what was fixed in the sample", () =>
    visit({}, async (page) => {
      let script = Promise.withResolvers<void>();
      await page.route("**/assets/index-*.js", (route) => script.promise.then(() => route.continue()));
      const begin = () => {
        script = Promise.withResolvers();
        return page.goto(base, { waitUntil: "commit" });
      };
      const trySample = async () => {
        await begin();
        await button(page, "Try the sample").click();
        await page.getByText("Reading the sample").waitFor();
        script.resolve();
        await hasFocus(page.getByRole("heading", { name: "Sample worksheet.docx" }));
      };
      await trySample();
      await button(page, "Do these 10").click();
      await page.goBack();
      await button(page, "Try the sample from the start").waitFor();
      await trySample();
      await left(page, 4).first().waitFor();

      await begin();
      const chooser = page.waitForEvent("filechooser");
      await button(page, "Open your own Word file").click();
      const dialog = await chooser;
      script.resolve();
      await page.locator("#sample").waitFor({ state: "detached" }); // the page is alive now, and the dialog is still open
      await dialog.setFiles(docx("Rivers.docx", sheet("Name a river.")));
      await hasFocus(page.getByRole("heading", { name: "Rivers.docx" }));
    }));

  for (const colorScheme of ["light", "dark"] as const) {
    test(`axe finds nothing wrong in ${colorScheme}`, () =>
      visit({ colorScheme, reducedMotion: "reduce" }, async (page) => {
        await page.goto(base);
        for (const light of ["Out loud", "On paper", "Fixed"]) {
          await button(page, light).click();
          await passesAxe(page, `start page, ${light}`);
        }
        await page.getByRole("link", { name: "Limits and privacy" }).click();
        await hasFocus(page.getByRole("heading", { name: "Limits and privacy" }));
        await passesAxe(page, "limits and privacy");
        await openSample(page);
        await passesAxe(page, "worksheet");
        for (const spot of [
          "Math typed as plain text",
          "Only looks like a heading",
          "Picture with no description",
          "Needs color to follow",
          "Maybe a picture of an equation",
        ]) {
          await strip(page, spot).click();
          await page.locator("form [data-leave]").waitFor();
          await passesAxe(page, spot);
          if (spot.startsWith("Picture"))
            assert.equal(
              await page.locator("form img").evaluate((picture) => getComputedStyle(picture).backgroundColor),
              "rgb(255, 255, 255)",
            ); // black lines on a see-through background
        }
        await button(page, "Blank, not heard").first().click();
        await passesAxe(page, "a blank");
        await button(page, "Put in all 8 boxes").click();
        await passesAxe(page, "after fixing");
        await passesAxe(await studentPage(page), "student page");
        await passesAxe(page, "the end");
        await openFile(page, "Rivers.docx", sheet("Use the red line."));
        await page.goto(base);
        await button(page, "Forget Rivers.docx").click();
        await passesAxe(page, "kept worksheets");
        await openFile(page, "Areas.docx", AREAS);
        await button(page, "Choices or parts?").first().click();
        await passesAxe(page, "choices or parts");
        await button(page, "Choices, one box").click();
        await button(page, "Same for the 2 others like it").waitFor();
        await passesAxe(page, "the same answer for others");
      }));
  }

  for (const width of [320, 375, 768, 1280]) {
    test(`nothing runs off the side at ${width} px`, () =>
      visit({ viewport: { width, height: 800 }, reducedMotion: "reduce" }, async (page) => {
        const check = async (at: Page | Frame, name: string) => {
          const over = await at.evaluate(() => ({
            page: document.documentElement.scrollWidth - innerWidth,
            parts: [...document.querySelectorAll("main *, header *, footer *")]
              .filter((part) => {
                const { left, right } = part.getBoundingClientRect();
                const end = part.localName === "p" ? left + part.scrollWidth : right; // a long word can run out of its own paragraph
                return part.checkVisibility() && !part.closest("[inert], .sr-only, [role=img] > *") && end > innerWidth + 1; // the start page cuts its picture off
              })
              .map((part) => part.outerHTML.slice(0, 120)),
          }));
          assert.deepEqual(over, { page: 0, parts: [] }, name);
        };
        await page.goto(base);
        await check(page, "start page");
        await page.getByRole("link", { name: "Limits and privacy" }).click();
        await hasFocus(page.getByRole("heading", { name: "Limits and privacy" }));
        await check(page, "limits and privacy");
        await openSample(page);
        await check(page, "worksheet");
        for (const spot of ["Math typed as plain text", "Picture with no description"]) {
          await strip(page, spot).click();
          await page.locator("form [data-leave]").waitFor();
          await check(page, spot);
        }
        await check(await studentPage(page), "student page");
        await openFile(page, `${"Homework_week_12_".repeat(6)}.docx`, sheet("Use the red line."));
        await finish(page);
        await button(page, "Save the page for the student").click();
        await page.getByText("Look in your downloads for Homework").waitFor();
        await check(page, "saved");
        await page.goto(base);
        await button(page, "Forget Sample worksheet.docx").click();
        await check(page, "kept worksheets");
        await openFile(page, "Areas.docx", AREAS);
        await button(page, "Choices or parts?").first().click();
        await check(page, "choices or parts");
        await button(page, "Choices, one box").click();
        await button(page, "Same for the 2 others like it").waitFor();
        await check(page, "the same answer for others");
      }));
  }

  test("every worksheet keeps its fixes until it is forgotten, and forgetting one leaves nothing of it and all of the others", () =>
    visit({}, async (page) => {
      await openFile(page, "Biology.docx", sheet("Look at the cell.", PICTURE, "1. Which part makes energy?"));
      await describePicture(page, "An animal cell.");
      await everything(page);
      await openFile(page, "History.docx", sheet("Study the map.", PICTURE, "1. Name a river."));
      await strip(page, "Picture with no description").click();
      await page.getByLabel("What does the picture show?").fill("A map of Eur");
      await everything(page);
      await openSample(page);
      await button(page, "Math typed as plain text").click();
      await button(page, "Leave it as it is").click();
      await everything(page);

      await page.goto(base);
      await goBack(page, "Biology.docx").click();
      await left(page, 1).waitFor(); // the picture is described, and the answer has no box yet
      await page.goto(base);
      await goBack(page, "History.docx").click();
      await strip(page, "Picture with no description").click();
      assert.equal(await page.getByLabel("What does the picture show?").inputValue(), "A map of Eur"); // typed, and not used yet
      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await page.getByText(/^1 spot left, last open .+ [AP]M$/).waitFor(); // the same number as beside the sheet of Biology.docx
      assert.deepEqual(await keptNames(page), ["History.docx", "Biology.docx", "Sample worksheet.docx"]); // the last one that was open comes first

      // Back and forward go to the worksheet that was there, not to the one that was open last.
      await goBack(page, "Biology.docx").click();
      await page.getByRole("heading", { name: "Biology.docx" }).waitFor();
      await page.goBack();
      await page.goBack();
      await page.getByRole("heading", { name: "History.docx" }).waitFor();
      await page.goForward();

      const [tab] = await Promise.all([
        page.context().waitForEvent("page"),
        goBack(page, "Biology.docx").click({ modifiers: ["ControlOrMeta"] }),
      ]);
      await tab.getByRole("heading", { name: "Biology.docx" }).waitFor();
      await tab.reload();
      await tab.getByRole("heading", { name: "Biology.docx" }).waitFor();
      await tab.close();

      await tabTo(button(page, "Forget Biology.docx"));
      await page.keyboard.press("Enter");
      await hasFocus(button(page, "Yes, forget it"));
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await hasFocus(button(page, "Forget Biology.docx")); // it was kept
      assert.match(await everything(page), /Biology.*animal cell/);
      await page.keyboard.press("Enter");
      await canAnswer(page);
      await page.keyboard.press("Enter");
      await hasFocus(page.getByText("Biology.docx is forgotten."));
      assert.deepEqual(await keptNames(page), ["History.docx", "Sample worksheet.docx"]);
      assert.doesNotMatch(await everything(page), /Biology|animal cell/);
      assert.match(await everything(page), /History.*A map of Eur/);

      await button(page, "Try the sample from the start").click(); // it has one place, so trying it often never pushes out real work
      await left(page, 14).waitFor();
      assert.doesNotMatch(await everything(page), /"fix":null/); // the next person finds nothing of the one before
      await page.goto(base);
      assert.deepEqual(await keptNames(page), ["Sample worksheet.docx", "History.docx"]);

      // The question comes up under the pointer and the focus. A hasty second click is no answer to it, and neither is a key that
      // is held.
      const all = button(page, "Forget all 2 worksheets");
      await all.dblclick();
      await button(page, "Keep them").click();
      await hasFocus(all);
      await page.keyboard.down("Enter");
      await canAnswer(page);
      await page.keyboard.down("Enter"); // the key repeats
      await page.keyboard.up("Enter");
      assert.match(await everything(page), /A map of Eur.*Sample worksheet/);
      await button(page, "Yes, forget them all").click();
      await hasFocus(page.getByText("All 2 worksheets are forgotten."));
      assert.equal(await page.getByText("Go back to").count(), 0);
      assert.equal(await everything(page), "[[[],[]],{},{}]");

      // An earlier version kept what was typed into the student page here. It goes too.
      await page.evaluate(() => localStorage.setItem("worksheet a1 1700000000000 0.5", '["History",{"1":["1.","The Rhine"]}]'));
      await page.goto(base);
      await page.waitForFunction(() => localStorage.length === 0);
    }));

  test("the worksheet that the first version kept is still there after the update", () =>
    visit({}, async (page) => {
      const file = sheet("Use the red line.", PICTURE);
      const steps = [
        {
          path: [1],
          fix: { kind: "describe", part: 0, text: "A river with two bends." },
          problem: { code: "picture-no-description", part: 0, why: "" },
        },
      ];
      await page.route("**/before", (route) =>
        route.fulfill({ contentType: "text/html", body: '<link rel="icon" href="data:,">' }),
      );
      const first = async (work?: object) => {
        await page.goto(`${base}/before`); // the same site, without the app
        await page.evaluate(
          ([bytes, work]) =>
            new Promise<void>((resolve) => {
              indexedDB.deleteDatabase("handout-loud");
              const request = indexedDB.open("handout-loud", 1);
              request.onupgradeneeded = () => {
                const desk = request.result.createObjectStore("desk");
                desk.put({ name: "Rivers.docx", bytes: new Uint8Array(bytes) }, "file");
                if (work) desk.put(work, "steps");
              };
              request.onsuccess = () => resolve(request.result.close());
            }),
          [[...file], work] as const,
        );
        await page.goto(base);
      };
      await first(); // a file that nothing is known about still comes back
      await goBack(page, "Rivers.docx").click();
      await left(page, 3).waitFor(); // the color, the picture, and no place to answer

      const lines = readDocx(file, DOMParser).blocks.map(
        (block) => JSON.stringify(block, (key, value) => (["src", "asks"].includes(key) ? undefined : value)).length,
      ); // that version did not know "asks"
      await first({ id: `${Date.UTC(2026, 11, 1, 12)} 0.5`, lines: lines.join(" "), steps });
      await page.getByText("Last open Dec 1, 2026").waitFor(); // it did not count what is left
      await goBack(page, "Rivers.docx").click();
      await left(page, 2).waitFor();
      assert.match((await page.locator("ol > li").last().textContent())!, /A river with two bends/);
      await page.reload();
      await left(page, 2).waitFor();
    }));

  test("twenty worksheets are kept, and the page says which one goes next", () =>
    visit({ viewport: { width: 320, height: 800 } }, async (page) => {
      const long = `${"Homework_week_12_".repeat(6)}.docx`;
      /** A name without spaces must not run off the side of a phone. */
      const says = async (words: string) => {
        await page.getByText(words).waitFor();
        assert.equal(await page.getByText(words).evaluate((line) => line.scrollWidth - line.clientWidth), 0);
      };
      await openFile(page, long, sheet("Use the red line."));
      await left(page, 2).waitFor();
      await page.goto(base);
      assert.equal(await page.getByText("This browser keeps 20 worksheets").count(), 0);
      await page.evaluate(async () => {
        const done = <T>(request: IDBRequest<T>) =>
          new Promise<T>((resolve) => (request.onsuccess = () => resolve(request.result)));
        const db = await done(indexedDB.open("handout-loud"));
        const shelf = db.transaction(["works", "files"], "readwrite");
        const [works, files] = ["works", "files"].map((name) => shelf.objectStore(name));
        const [[first], [bytes]] = await Promise.all([done(works.getAll()), done(files.getAll())]);
        for (let i = 2; i <= 20; i++) {
          works.put({ ...first, id: `copy ${i}`, name: `Worksheet ${i}.docx`, at: first.at + i });
          files.put(bytes, `copy ${i}`);
        }
        await new Promise((resolve) => (shelf.oncomplete = resolve));
        db.close();
      });
      await page.reload();
      await says(`This browser keeps 20 worksheets. Opening another one forgets the oldest, ${long}, and its fixes.`);
      await openFile(page, `New ${long}`, sheet("Look at the map on the left.", "____"));
      const other = await page.context().newPage();
      await other.goto(base);
      await other.getByText("forgets the oldest, Worksheet 2.docx, and its fixes.").waitFor();
      const names = await keptNames(other);
      assert.deepEqual([names.length, names[0], names.at(-1)], [20, `New ${long}`, "Worksheet 2.docx"]);
      assert.doesNotMatch(await everything(other), /"Homework/);

      // Forgotten there, it is only open here. It takes no room, so the next one pushes nothing out.
      await button(other, `Forget New ${long}`).click();
      await button(other, "Yes, forget it").click();
      await hasFocus(other.getByText("is forgotten."));
      await openNext(page);
      await button(page, "Leave it as it is").click();
      await page.getByRole("alert").waitFor();
      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await says(`This browser is not keeping New ${long}. Opening another worksheet loses it and its fixes.`);
      await page.getByText("Not kept by this browser").waitFor();
      assert.deepEqual(
        [(await keptNames(page)).length, await page.getByText("This browser keeps 20 worksheets").count()],
        [20, 0],
      );
      await openFile(other, "New.docx", sheet("Look at the map on the left."));

      await openFile(page, "Worksheet 3.docx", sheet("Use the red line.")); // it is kept already, so nothing has to go
      await openFile(page, "Worksheet 2.docx", sheet("Name a river.")); // another file with the name of the one that goes
      assert.equal(await page.getByText("The earlier file is still on the start page").count(), 0);
      await page.goto(base);
      await page.getByText("forgets the oldest, Worksheet 4.docx, and its fixes.").waitFor();
      const [first, second, ...rest] = await keptNames(page);
      assert.deepEqual(
        [first, second, rest.length, rest.includes("Worksheet 2.docx")],
        ["Worksheet 2.docx", "Worksheet 3.docx", 18, false],
      );
    }));

  test("two worksheets in two tabs each keep their own fixes, and one worksheet in two tabs is never written over", () =>
    visit({}, async (first) => {
      const second = await first.context().newPage();
      await openFile(
        first,
        "Biology.docx",
        sheet(
          "Look at the cell.",
          PICTURE,
          ...Array.from({ length: 30 }, (_, i) => `Read part ${i + 1}.`),
          "Use the red line.",
          "____",
        ),
      );
      await openFile(second, "History.docx", sheet("Study the map.", PICTURE));
      await describePicture(first, "An animal cell.");
      await describePicture(second, "A map of Europe.");
      await Promise.all([first, second].map(everything));
      await reload(first);
      await left(first, 2).waitFor();
      await reload(second);
      await left(second, 1).waitFor();

      await second.getByRole("link", { name: "Handout Loud, start page" }).click();
      await goBack(second, "Biology.docx").click();
      await openNext(second);
      await second.getByLabel(/^Say it without colou?r/).fill("Use the steep line.");
      await second.keyboard.press("Enter");
      await left(second, 1).waitFor();
      await openNext(first);
      await button(first, "Leave it as it is").click();
      const lost = first
        .getByRole("alert")
        .filter({ hasText: "Another tab opened or forgot this worksheet. Your work here is no longer kept" });
      await lost.waitFor();
      const { y, height } = (await lost.boundingBox())!;
      assert.ok(y > 0 && y + height <= 800); // in view, also down at the last line

      // On the start page these are two worksheets, and forgetting the one that is not kept leaves the other.
      await first.getByRole("link", { name: "Handout Loud, start page" }).click();
      await first.getByText("Not kept by this browser").waitFor();
      assert.deepEqual(await keptNames(first), ["Biology.docx", "Biology.docx", "History.docx"]);
      await button(first, "Forget Biology.docx").first().click();
      await button(first, "Yes, forget it").click();
      await hasFocus(first.getByText("Biology.docx is forgotten."));
      assert.deepEqual(await keptNames(first), ["Biology.docx", "History.docx"]);
      await second.reload();
      const steep = (page: Page) => page.locator("ol > li", { hasText: "Use the steep line." });
      await steep(second).waitFor();

      // Forgotten in one tab is forgotten, also when another tab has the same worksheet open since.
      await goBack(first, "Biology.docx").click();
      await steep(first).waitFor();
      await finish(second);
      await button(second, "Forget this worksheet").click();
      await button(second, "Yes, forget it").click();
      await second.getByRole("heading", { name: "Hear your Word worksheet" }).waitFor();
      await first.reload();
      await first.getByRole("heading", { name: "No worksheet is open" }).waitFor();
      await first
        .getByRole("alert")
        .filter({ hasText: "The worksheet that was open here is no longer in this browser." })
        .waitFor();
      assert.deepEqual(await keptNames(first), ["History.docx"]);
    }));

  test("going back while a worksheet is still being opened shows the one that was there", () =>
    visit({}, async (page) => {
      await openFile(page, "Biology.docx", sheet("Look at the cell.", "Use the red line.", "____"));
      await openFile(page, "History.docx", sheet("Study the map."));
      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await goBack(page, "Biology.docx").evaluate(async (link: HTMLElement) => {
        const back = () =>
          new Promise((resolve) => {
            addEventListener("popstate", resolve, { once: true });
            history.back();
          });
        link.click();
        while (!document.querySelector("h1")?.textContent.startsWith("Opening"))
          await new Promise((resolve) => setTimeout(resolve));
        await back(); // to the start page
        await back(); // to History.docx, and the page is held up here until Biology.docx is ready to be shown
        for (const until = performance.now() + 150; performance.now() < until;);
      });
      const title = page.getByRole("heading", { name: "History.docx", exact: true });
      await title.waitFor();
      await page.waitForTimeout(300);
      assert.ok(await title.isVisible());

      // Back in the moment of a change that is not kept, because another tab has that worksheet since. It is only on this screen,
      // so it stays there.
      await page.evaluate(() => history.go(2));
      await openNext(page);
      const other = await page.context().newPage();
      await other.goto(base);
      await goBack(other, "Biology.docx").click();
      await left(other, 2).waitFor();
      await everything(other);
      await button(page, "Leave it as it is").evaluate((leave: HTMLElement) => {
        leave.click();
        history.go(-2);
      });
      await page.getByRole("alert").filter({ hasText: "Your work here is no longer kept" }).waitFor();
      await page.waitForTimeout(300);
      assert.ok(await page.getByRole("heading", { name: "Biology.docx", exact: true }).isVisible());
    }));

  test("a fix belongs to one line of one file, and comes back when that file is opened again", () =>
    visit({}, async (page) => {
      const file = ["Use the red line.", PICTURE, "Look at the graph on the right."]; // with no place to answer, which is a spot too
      await openFile(page, "Rivers.docx", sheet(...file));
      await describePicture(page, "A river with two bends.");
      await button(page, "Next spot").click();
      await page.getByLabel("Say it without pointing at the page").fill("Look at Figure 1.");
      await page.keyboard.press("Enter");
      await page.locator('[data-stop="2"]').click({ position: { x: 5, y: 5 } }); // the picture, which is described
      await button(page, "Undo the last change to line 2").click();
      await left(page, 3).waitFor();
      await page.locator("ol > li", { hasText: "Look at Figure 1." }).waitFor();
      const field = page.getByLabel("What does the picture show?");
      assert.equal(await field.inputValue(), "A river with two bends."); // to change, not to type again
      await field.fill("A river with three bends.");
      await button(page, "Use this description").click();
      await everything(page);

      await openFile(page, "Rivers.docx", sheet(...file.with(2, "Look at the map on the left."))); // corrected in Word
      await page
        .getByText(
          "1 of the 2 things you did are put back. The other lines, or the lines around them, have changed. The earlier file is still on the start page, as you left it.",
        )
        .last()
        .waitFor();
      await left(page, 3).waitFor();
      await openFile(page, "Lakes.docx", sheet(...file));
      await left(page, 4).waitFor();
      await reload(page);
      await left(page, 4).waitFor();

      await openFile(page, "Rivers.docx", sheet("Use the blue line.", "Name a river.")); // another worksheet with the same name
      await page.getByText("The earlier file is still on the start page, as you left it.").last().waitFor();
      await left(page, 2).waitFor();
      await openFile(page, "Rivers.docx", sheet(...file));
      await page.getByText("Everything you did is put back.").last().waitFor();
      await left(page, 2).waitFor();
      await page.goto(base);
      await goBack(page, "Lakes.docx").waitFor();
      assert.deepEqual(await keptNames(page), ["Rivers.docx", "Rivers.docx", "Lakes.docx", "Rivers.docx"]);
    }));

  test("leaving one picture leaves only that one, and typed words are kept until they are used", () =>
    visit({}, async (page) => {
      const two = p(words("Compare these: ____.") + image(1, "Picture 1", 4, 3) + image(2, "Picture 2", 4, 3));
      await openFile(page, "Two.docx", Buffer.from(makeDocx(two)));
      await strip(page, "Picture with no description").first().click();
      await button(page, "Leave it as it is").click();
      await openNext(page);
      const field = page.getByLabel("What does the picture show?");
      await hasFocus(field);
      await field.fill("Two lines from zero.");
      await page.keyboard.press("Escape");
      await hasFocus(button(page, "Picture with no description"));
      await openNext(page);
      assert.equal(await field.inputValue(), "Two lines from zero.");

      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await page.getByRole("link", { name: "Go back to Two.docx" }).click();
      await openNext(page);
      assert.equal(await field.inputValue(), "Two lines from zero.");
      await page.reload();
      await openNext(page);
      assert.equal(await field.inputValue(), "Two lines from zero.");

      await finish(page); // the end says so, and leads back to the words
      await page
        .getByRole("listitem")
        .filter({ hasText: "What you typed there is not used yet." })
        .getByRole("button", { name: "Line 1" })
        .click();
      assert.equal(await field.inputValue(), "Two lines from zero.");
      await button(page, "Use this description").click();
      await finish(page);
      await page.getByRole("heading", { name: "No spots left" }).waitFor();
      await page.getByText("Left as it is: Line 1.").waitFor(); // the other picture
      assert.equal(await page.getByText("What you typed there is not used yet.").count(), 0);

      await openFile(page, "Two.docx", Buffer.from(makeDocx(PICTURE + two))); // a picture added above
      await page.getByText("Everything you did is put back.").last().waitFor();
      await left(page, 2).waitFor(); // the new picture, and the box
    }));

  test("the Word file has the fixes in it, and names the line it had to leave alone", () =>
    visit({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" }, async (page) => {
      const field = `<w:fldSimple w:instr=" REF q1 ">${words("Look at the graph on the right.")}</w:fldSimple>`; // words that Word fills in again by itself
      const lines = [
        words("Part B", "<w:b/>"),
        PICTURE,
        words("Use the graph on the left: ____."),
        words("Solve x^2 = 9."),
        field,
      ];
      await openFile(
        page,
        "Rivers.docx",
        Buffer.from(makeDocx(lines.map((line) => (line === PICTURE ? line : p(line))).join(""))),
      );
      const word = button(page, "Save the Word file");
      const reword = async (text: string) => {
        await page.getByLabel("Say it without pointing at the page").fill(text);
        await button(page, "Use these words").click();
      };
      await finish(page);
      await word.click();
      await page.getByText("No Word file was made, because it would be the same as yours.").waitFor();
      await goOn(page);

      await button(page, "Only looks like a heading").click();
      await button(page, "Make it a level 1 heading").click();
      await describePicture(page, "A river with two bends.");
      await button(page, "Points to a place on the page").first().click();
      await reword("Use Figure 1:"); // the blank after these words stays
      await openNext(page);
      await hasFocus(page.locator("math-field"));
      await button(page, "Use this equation").click();
      await openNext(page);
      await reword("Look at Figure 1.");
      await openNext(page); // what one press could have done comes last
      await button(page, "Put in all 2 boxes").click();
      await finish(page);

      const [download] = await Promise.all([page.waitForEvent("download"), word.click()]);
      assert.equal(download.suggestedFilename(), "Rivers fixed.docx");
      const became = page.getByText(
        /^Look in your downloads for Rivers fixed\.docx\. The new file was read again: .+ The fix in this line could not be put into it safely: Line 5\./,
      );
      await became.getByRole("button", { name: "Line 5" }).waitFor();
      const seen = await became.evaluate((part) => {
        const { left, bottom } = part.getBoundingClientRect();
        return part.contains(document.elementFromPoint(left + 5, bottom - 5));
      });
      assert.ok(seen, "what became of the file is in view");
      const file = readFileSync(await download.path());
      const xml = strFromU8(unzipSync(file)["word/document.xml"]);
      for (const part of ['<w:pStyle w:val="Heading1"/>', 'descr="A river with two bends."', "<m:sSup>", field])
        assert.ok(xml.includes(part), part);
      assert.match(xml.replace(/<[^>]+>/g, ""), /Use Figure 1: ____\./);

      await openFile(page, "Rivers fixed.docx", file);
      await left(page, 3).waitFor(); // the one that was left alone, and the two boxes, which are only on the student page
      await page.getByText("x squared equals 9").first().waitFor();

      await openFile(page, "Rivers.docm", Buffer.from(makeDocx(p(words("Look at the graph on the right."))))); // dropped on the page, a file with macros opens too
      await strip(page, "Points to a place on the page").click();
      await reword("Look at Figure 1.");
      await finish(page);
      const [macros] = await Promise.all([page.waitForEvent("download"), word.click()]);
      assert.equal(macros.suggestedFilename(), "Rivers fixed.docm");
    }));

  test("one answer about a) and b) can go for every question like it, and undo takes it back", () =>
    visit({}, async (page) => {
      const { keyboard } = page;
      const says = (text: string) => page.locator("p[role=status]", { hasText: text }).waitFor();
      await openFile(page, "Areas.docx", AREAS);
      await left(page, 9).waitFor(); // three questions with a) and b), a box for each of them, the picture, and two lines with no box
      await tabTo(button(page, "Next spot"));
      await keyboard.press("Enter");
      await page.getByText("Are a) and b) choices, or parts to answer one by one?").waitFor();
      const guess = button(page, "Choices, one box");
      await hasFocus(guess);
      await tabTo(button(page, "Parts, a box for each"));
      await keyboard.press("Enter");
      await hasFocus(button(page, "Next spot"));
      await says("Fixed. The student gets a box each for a) and b). 9 left."); // one question less, and one box more
      await tabTo(button(page, "Undo the last change to line 2"));
      await keyboard.press("Enter");
      await hasFocus(guess);
      await keyboard.press("Enter");
      await hasFocus(button(page, "Next spot"));
      await says("Fixed. The student gets one box for a) and b). 8 left.");

      await tabTo(button(page, "Same for the 2 others like it"));
      await keyboard.press("Enter");
      await says("6 left.");
      await hasFocus(button(page, "Next spot"));
      await tabTo(button(page, "Undo"));
      await keyboard.press("Enter");
      await left(page, 8).waitFor();
      await button(page, "Same for the 2 others like it").click();
      await left(page, 6).waitFor();
      await page.locator('[data-stop="5"]').click(); // one of the others, by itself
      await button(page, "Undo the last change to line 5").click();
      await hasFocus(guess);
      await left(page, 7).waitFor();
    }));

  test("a gap that may be nothing is asked about once, and the answer can go for every line like it", () =>
    visit({}, async (page) => {
      const says = (text: string) => page.locator("p[role=status]", { hasText: text }).waitFor();
      await openFile(
        page,
        "Letters.docx",
        sheet("Write the missing letters.", "The c_t sat on the m_t.", "A d_g.", `Water boils at${" ".repeat(12)}degrees.`),
      );
      await left(page, 4).waitFor(); // a question for each of the three lines, and the box under the first
      await openNext(page);
      await page.getByText("Is this a place to write?").waitFor();
      const yes = button(page, "Yes, a blank");
      await hasFocus(yes);
      await button(page, "No, nothing").click();
      await says("Left as it is. 3 left.");
      await button(page, "Undo the last change to line 2").click();
      await hasFocus(yes);
      await yes.click();
      await says("Fixed. The student gets a box for each gap. 4 left."); // two boxes more, and the one above them and the question less
      await button(page, "Same for the other one like it").click(); // the wide gap is not like it
      await says("Line 3 is fixed too. 4 left.");
      await openNext(page);
      await button(page, "No, nothing").click();
      await left(page, 3).waitFor();
      await button(page, "Do these 3").click();
      await reload(page);
      const student = await studentPage(page);
      const names = await student
        .locator("[aria-label*=lank]")
        .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
      assert.deepEqual(names, ["Blank 1 of 3, after The c", "Blank 2 of 3, after t sat on the m", "Blank 3 of 3, after A d"]);
      const [download] = await Promise.all([page.waitForEvent("download"), button(page, "Save the Word file").click()]);
      const { blocks } = readDocx(readFileSync(await download.path()), DOMParser);
      assert.deepEqual(
        blocks.map((block) =>
          block.kind === "table" ? "" : block.parts.map((part) => (part.type === "text" ? part.text : part.type)).join("|"),
        ),
        [
          "Write the missing letters.",
          "The c|blank|t sat on the m|blank|t.",
          "A d|blank|g.",
          `Water boils at${" ".repeat(12)}degrees.`,
        ],
      );
    }));

  test("an empty table with some cells shaded leads to Word, because no words of it can be changed", () =>
    visit({}, async (page) => {
      const cell = (fill: string) =>
        `<w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr>${p("")}</w:tc>`;
      const bar = `<w:tbl><w:tr>${["808080", "808080", "808080", "auto"].map(cell).join("")}</w:tr></w:tbl>`;
      await openFile(
        page,
        "Bar.docx",
        Buffer.from(makeDocx(p(words("1. What fraction of the bar is shaded? ____")) + bar + p(words("Good work.")))),
      );
      await left(page, 2).waitFor(); // the blank and the bar, and no box in the bar
      await strip(page, "Needs color to follow").click();
      await page.getByText("The student hears an empty table, and not that 3 of its 4 cells are shaded.").waitFor();
      await page.getByText("Describe the shading in a line above the table in Word and save.").waitFor();
      await button(page, "Leave it as it is").click();
      await left(page, 1).waitFor();
    }));

  test("the end says what is still missing, and a picture can get a box right after it", () =>
    visit({}, async (page) => {
      const end = (text: string) => page.getByRole("heading", { name: text, exact: true });
      await openFile(page, "Areas.docx", AREAS);
      await button(page, "Choices or parts?").first().click();
      await button(page, "Choices, one box").click();
      await button(page, "Same for the 2 others like it").click();
      await strip(page, "Picture with no description").click();
      await button(page, "Leave it as it is").click();
      await finish(page);
      await hasFocus(end("2 spots left"));
      assert.deepEqual(await page.locator("#hand-out + ul > li").allTextContents(), [
        "Line 11, no box to answer in",
        "Line 12, no box to answer in",
      ]);
      const asItIs = page.getByText("Left as it is: Line 12."); // that counts as done, and is still named
      await asItIs.waitFor();
      await page.locator("#hand-out + ul").getByRole("button", { name: "Line 12" }).click();
      await page.getByText('The student hears "graphic" and has nowhere to type.').waitFor();
      await button(page, "Give it a small box").click();
      await left(page, 4).waitFor(); // line 11, and the three boxes that are still to be put in
      await finish(page);
      await end("1 spot left").waitFor();
      await left(page, 1).waitFor(); // on the student page the three are in
      const student = await studentPage(page);
      assert.equal(
        await student.locator("img").evaluate((picture) => picture.parentElement!.nextElementSibling!.getAttribute("aria-label")),
        "Answer to picture 1",
      );
      await button(page, "This line needs no box").click();
      await hasFocus(end("No spots left"));
      await reload(page);
      await finish(page);
      await page.getByText("1 line gets no box.").waitFor(); // what was said can be taken back, also after a reload
      await button(page, "Undo").click();
      await hasFocus(end("1 spot left"));
      await button(page, "This line needs no box").click();
      await hasFocus(end("No spots left"));
      await asItIs.getByRole("button").click();
      await page.getByLabel("Answer box for line 12").selectOption("Large box");
      await button(page, "Undo the last change to line 12").click();
      await button(page, "It is only decoration").click();
      await finish(page);
      await hasFocus(end("No spots left"));
      assert.deepEqual([await page.locator("#hand-out + ul").count(), await asItIs.count()], [0, 0]);
    }));

  test("a part of the file that could not be read is a spot, and the student page is not ready with it", () =>
    visit({}, async (page) => {
      const choices = `<w:sdt><w:sdtPr><w:dropDownList>${["mitosis", "meiosis"].map((name) => `<w:listItem w:displayText="${name}" w:value="${name}"/>`).join("")}</w:dropDownList></w:sdtPr><w:sdtContent>${words("Choose an item.")}</w:sdtContent></w:sdt>`;
      await openFile(page, "Cells.docx", Buffer.from(makeDocx(p(words("1. Skin grows by ") + choices + words(" Why? ____")))));
      await button(page, "Do this one").click();
      await left(page, 1).waitFor();
      await finish(page);
      await page.getByRole("heading", { name: "1 spot left" }).waitFor();
      assert.equal(
        await page.locator("#hand-out + ul > li").textContent(),
        'Not on the student page, "drop-down choices: mitosis, meiosis" in your Word file',
      );
      await button(page, "Not on the student page").click();
      await button(page, "Leave it as it is").click();
      await left(page, 0).waitFor();
      await finish(page);
      await page.getByRole("heading", { name: "No spots left" }).waitFor();
      await page.getByText('Left as it is: "drop-down choices: mitosis, meiosis" in your Word file.').waitFor();
    }));

  test("a table or a line that is no place to answer loses its boxes with one press, and gets them back", () =>
    visit({}, async (page) => {
      const row = (...cells: string[]) =>
        `<w:tr>${cells.map((text) => `<w:tc>${p(text && words(text))}</w:tc>`).join("")}</w:tr>`;
      const names = async () =>
        (await studentPage(page))
          .locator("main :is(input, textarea)[aria-label]")
          .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
      const lines = [
        p(words("Hamburger ____ $4.50")),
        `<w:tbl>${row("Mon", "Tue")}${row("", "1")}${row("7", "8")}</w:tbl>`,
        p(words("1. How many Mondays are there?")),
      ];
      await openFile(page, "December.docx", Buffer.from(makeDocx(lines.join(""))));
      await button(page, "Do these 3").click();
      const all = await names();
      assert.equal(all.length, 3);
      await goOn(page);
      const none = button(page, "No boxes here");
      await page.locator('[data-stop="2.1"]').click();
      await none.click();
      await page.getByText("Fixed. The student gets no box in this table.", { exact: true }).waitFor();
      await button(page, "Undo").click();
      await none.click();
      await page.locator('[data-stop="1"]').click();
      await none.click();
      await page.getByText("Fixed. The student gets no box here.", { exact: true }).waitFor();
      await reload(page);
      await left(page, 0).waitFor();
      assert.deepEqual(await names(), all.slice(-1)); // and the box that stays keeps its name
      await page.getByRole("heading", { name: "No spots left" }).waitFor();
      await goOn(page);
      for (const stop of ["1", "2.1"]) {
        await page.locator(`[data-stop="${stop}"]`).click();
        await button(page, "Give the boxes back").click();
        await none.waitFor();
      }
      assert.deepEqual(await names(), all);
    }));

  test("in the list, what can be done at a row of a long table stands right under that row", () =>
    visit({ viewport: { width: 390, height: 700 } }, async (page) => {
      const rows = Array.from(
        { length: 20 },
        (_, i) =>
          `<w:tr>${["Mon", i ? `${i}` : "Tue", ""].map((text) => `<w:tc>${p(text && words(text))}</w:tc>`).join("")}</w:tr>`,
      );
      await openFile(page, "Year.docx", Buffer.from(makeDocx(`<w:tbl>${rows.join("")}</w:tbl>`)));
      await button(page, /^Do these/).click();
      const row = page.locator('[data-stop="1.9"]');
      const under = async (part: Locator) => {
        const [above, below] = [await row.boundingBox(), await part.boundingBox()];
        assert.ok((await inSight(part)) && below!.y - above!.y - above!.height < 20);
      };
      await row.click();
      await under(button(page, "No boxes here"));
      await button(page, "No boxes here").click();
      await under(page.getByText("Fixed. The student gets no box in this table.", { exact: true }));
      await button(page, "Undo").click();
      await under(button(page, "No boxes here"));
    }));

  test("while a sheet has no place to answer, every line offers one, also a heading and a cell", () =>
    visit({}, async (page) => {
      const cell = (text: string) => `<w:tc>${p(words(text))}</w:tc>`;
      await openFile(
        page,
        "Lab.docx",
        Buffer.from(
          makeDocx(
            p(words("Hypothesis"), '<w:pStyle w:val="Heading1"/>') +
              `<w:tbl><w:tr>${cell("Definition")}${cell("Facts")}</w:tr></w:tbl>`,
          ),
        ),
      );
      await left(page, 1).waitFor();
      await openNext(page);
      await page.locator('[data-stop="2.1"]').click(); // that closes the form
      await page.getByLabel('Answer box for "Facts"').selectOption("Small box");
      await left(page, 0).waitFor();
      await page.locator('[data-stop="1"]').click();
      await page.getByLabel("Answer box for line 1").selectOption("Large box");
      const student = await studentPage(page);
      assert.deepEqual(
        await student
          .locator("main :is(input, textarea)[aria-label]")
          .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label"))),
        ["Answer to Hypothesis", "Answer to Facts"],
      );
    }));

  test("a second file that is dropped, and one that is dropped on a worksheet, are not lost without a word", () =>
    visit({}, async (page) => {
      const drop = (...names: string[]) =>
        page.evaluate(
          ([file, names]) => {
            const dataTransfer = new DataTransfer();
            for (const name of names) dataTransfer.items.add(new File([new Uint8Array(file)], name));
            document.body.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
          },
          [[...sheet("Name a river: ____")], names] as const,
        );
      await page.goto(base);
      await button(page, "Try the sample").waitFor();
      await drop("Rivers.docx", "Lakes.docx", "Seas.docx");
      await page.getByRole("heading", { name: "Rivers.docx" }).waitFor();
      await page.getByText("Only the first of your 3 files is open.").last().waitFor();
      const says = page.getByRole("alert").filter({ hasText: 'That file was not opened. Press "Open another file" first.' });
      await page.locator('[data-stop="1"]').click(); // once the new page can be pressed
      await drop("Lakes.docx");
      await says.waitFor();
      assert.ok(await inSight(says));
      await page.locator('[data-stop="1"]').click();
      assert.equal(await says.count(), 0);
      assert.ok(await page.getByRole("heading", { name: "Rivers.docx" }).isVisible());
    }));

  test("the browser is asked to keep the worksheet once there is a fix in it", () =>
    visit({}, async (page) => {
      await page.addInitScript(() => {
        window.asked = 0;
        StorageManager.prototype.persist = async () => !!++window.asked;
      });
      await openSample(page);
      const asked = () => page.evaluate(() => window.asked);
      assert.equal(await asked(), 0);
      await button(page, "Do these 10").click();
      await button(page, "Picture with no description").first().click();
      await button(page, "Leave it as it is").click();
      assert.equal(await asked(), 1);
    }));

  test("a link in the preview opens in a window of its own, and the preview stays", () =>
    visit({}, async (page) => {
      const link = `<w:hyperlink r:id="rId9">${words("the video")}</w:hyperlink>`;
      await openFile(
        page,
        "Metals.docx",
        Buffer.from(
          makeDocx(p(`${words("Watch ")}${link}${words(" and write one fact: ____")}`), [
            ["rId9", "hyperlink", `${base}/about`, "External"],
          ]),
        ),
      );
      const student = await studentPage(page);
      const answer = student.locator("main input").last();
      await answer.fill("Gold is soft.");
      const [other] = await Promise.all([page.waitForEvent("popup"), student.getByRole("link", { name: "the video" }).click()]);
      await other.locator("h1").waitFor(); // it is not sealed like the preview, or its script would not run
      assert.equal(await answer.inputValue(), "Gold is soft.");
      const [file] = await Promise.all([page.waitForEvent("download"), button(page, "Save the page for the student").click()]);
      assert.ok(readFileSync(await file.path(), "utf8").includes(`<a href="${base}/about">`)); // what the student gets has the link of the worksheet
    }));

  test("a photo on the student page no longer says where it was taken", () =>
    visit({}, async (page) => {
      await page.goto(base);
      const plain = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 40;
        canvas.getContext("2d")!.fillRect(0, 0, 20, 40);
        return canvas.toDataURL("image/jpeg").split(",")[1];
      });
      const jpeg = Buffer.from(plain, "base64");
      const details = Buffer.from("Exif\0\0MM\0*37 degrees north");
      const photo = Buffer.concat([
        jpeg.subarray(0, 2),
        Buffer.from([0xff, 0xe1, 0, details.length + 2]),
        details,
        jpeg.subarray(2),
      ]);
      const body = p(words("Look.") + image(1, "Garden", 2, 2, "A garden").replace("rIdImg1", "rIdPhoto"));
      await openFile(
        page,
        "Garden.docx",
        Buffer.from(makeDocx(body, [["rIdPhoto", "image", "media/photo.jpg"]], { "word/media/photo.jpg": photo })),
      );
      const student = await studentPage(page);
      const [src, width] = await student
        .locator("img")
        .evaluate((picture: HTMLImageElement) => [picture.src, picture.naturalWidth] as const);
      assert.equal(width, 40);
      assert.doesNotMatch(Buffer.from(src.split(",")[1], "base64").toString("latin1"), /Exif|37 degrees/);
    }));

  test("a file it cannot read gets a plain reason, and a page without voice or storage says so", () =>
    visit(
      {},
      async (page) => {
        const chooser = page.waitForEvent("filechooser", { timeout: 30_000 }); // asked for early, or Chrome may open a real one first
        await page.goto(base);
        await tabTo(button(page, "Play this line"));
        await page.keyboard.press("Enter");
        await page.getByText("This browser has no English voice of its own, so the words show without sound.").waitFor();
        await tabTo(button(page, "Open your own Word file"), "Shift+Tab");
        await page.keyboard.press("Enter");
        await (await chooser).setFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
        assert.match((await page.getByRole("alert").textContent())!, /PDF/);
        await hasFocus(button(page, "Open your own Word file"));
        await page.keyboard.press("Tab");
        await hasFocus(button(page, "Try the sample"));
        await page.keyboard.press("Enter");
        await page.getByText("This browser has no English voice of its own").waitFor();
        await page.getByText("This browser is not keeping your work").waitFor();

        const refresh = async () => {
          const asked = page.waitForEvent("dialog"); // before a refresh throws it away
          await page.evaluate(() => void setTimeout(() => location.reload()));
          await (await asked).dismiss();
        };
        const start = page.getByRole("link", { name: "Handout Loud, start page" });
        await describePicture(page, "Two lines.");
        await refresh();
        await start.click();
        await page
          .getByText("This browser is not keeping Sample worksheet.docx. Opening another worksheet loses it and its fixes.")
          .waitFor();
        await refresh(); // it is nowhere else, so the start page asks as well
        await page.locator("input[type=file]").evaluate(
          (input: HTMLInputElement, file) => {
            const chosen = new DataTransfer();
            chosen.items.add(new File([new Uint8Array(file)], "Rivers.docx"));
            input.files = chosen.files;
            // The page hears of Back right after it began to read the other one, however slow this computer is.
            addEventListener("popstate", () => input.dispatchEvent(new Event("change", { bubbles: true })), {
              once: true,
              capture: true,
            });
            history.back();
          },
          [...sheet("Use the red line.")],
        );
        const title = page.getByRole("heading", { name: "Sample worksheet.docx" });
        await title.waitFor();
        await page.waitForTimeout(300);
        assert.ok(await title.isVisible());
        await start.click();
        await goBack(page, "Sample worksheet.docx").click();
        await page.getByRole("heading", { name: "13 spots a blind student would miss" }).waitFor();
      },
      () => {
        Object.defineProperty(window, "speechSynthesis", { value: undefined });
        Object.defineProperty(window, "indexedDB", { value: undefined });
      },
    ));
});
