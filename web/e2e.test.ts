/*
 * Drives the installed Chrome over the built page on the real server. Headless Chrome has no voices of its own, so a
 * stand-in that reports each word takes their place: what is checked is what would be said, not how it sounds.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, describe, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";
import { type Browser, type BrowserContextOptions, chromium, type Locator, type Page } from "playwright-core";
import { build } from "vite";
import { readDocx } from "../core/read-docx.ts";
import { image, makeDocx, p, run as words } from "../core/sample.ts";

declare global {
  interface Window {
    spoken: string[];
  }
}

let browser: Browser | undefined;
let skip: string | false = false;
try {
  browser = await chromium.launch({ channel: "chrome" });
} catch (problem) {
  if (!/is not found|doesn't exist/.test(String(problem))) throw problem;
  skip = "Google Chrome is not installed, so nothing was checked in a browser.";
}

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const root = new URL("..", import.meta.url).pathname;
let base = "";

function standInVoice() {
  let run = 0;
  window.spoken = [];
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => [{ name: "Stand-in", lang: "en-US", localService: true, default: true }],
    cancel: () => void run++,
    speak(line: SpeechSynthesisUtterance) {
      const mine = ++run;
      window.spoken.push(line.text);
      const words = [...line.text.matchAll(/\S+/g)];
      const step = (i: number) => {
        if (mine !== run) return;
        if (i === words.length) return line.onend?.({} as SpeechSynthesisEvent);
        line.onboundary?.({ name: "word", charIndex: words[i].index } as SpeechSynthesisEvent);
        setTimeout(step, 5, i + 1);
      };
      setTimeout(step, 5, 0);
    },
  });
  Object.defineProperty(window, "speechSynthesis", { value: synth });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    value: class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  });
}

/** Opens a fresh browser profile. Any request to another site, blocked or not, and any error on the page fails the test. */
async function visit(options: BrowserContextOptions, run: (page: Page) => Promise<void>, prepare: () => void = standInVoice) {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  context.setDefaultTimeout(10_000);
  const trouble: string[] = [];
  context.on("request", (request) => {
    if (!/^(data|blob|about):/.test(request.url()) && !request.url().startsWith(base)) trouble.push(`Asked for ${request.url()}`);
  });
  context.on("console", (message) => {
    if (message.type() === "error") trouble.push(message.text());
  });
  context.on("weberror", (error) => trouble.push(String(error.error())));
  await context.addInitScript(prepare);
  await run(await context.newPage());
  await context.close();
  assert.deepEqual(trouble, []);
}

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const hasFocus = (target: Locator) => target.and(target.page().locator(":focus-within")).waitFor();

/** Presses Tab until the wanted control has the focus, the way someone without a mouse gets there. */
async function tabTo(target: Locator, key = "Tab") {
  for (let i = 0; i < 90; i++) {
    await target.page().keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  assert.fail(`${key} never reached ${target}`);
}

async function openSample(page: Page) {
  await page.goto(base);
  await button(page, "Try the sample").click();
  await page.locator("ol > li").first().waitFor();
}

const PICTURE = p(image(1, "Picture 1", 4, 3));
const sheet = (...lines: string[]) => Buffer.from(makeDocx(lines.map((line) => (line === PICTURE ? line : p(words(line)))).join("")));
const AREAS = sheet("Areas", ...[1, 2, 3].flatMap((n) => [`${n}. Find the area of square ${n}.`, "a) 12 cm", "b) 14 cm"]), "4. Open the valve.", PICTURE);
const docx = (name: string, buffer: Buffer) => ({ name, buffer, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });

async function openFile(page: Page, name: string, file: Buffer) {
  await page.goto(base);
  await page.locator("input[type=file]").setInputFiles(docx(name, file));
  await page.getByRole("heading", { name }).waitFor();
}

/** What the band says is left. */
const left = (page: Page, count: number) => page.getByText(new RegExp(`(^|\\s)${count === 1 ? "1 spot" : `${count || "No"} spots`} left\\.`));
/** Opens the first spot from the line that is read. */
const openNext = (page: Page) => button(page, /^(Fix the first one|Next spot)$/).first().click();
/** Goes to the end. An open form has the column to itself, so it is closed first. */
async function finish(page: Page) {
  await page.keyboard.press("Escape");
  await button(page, /^Finish/).first().click();
}
const goOn = (page: Page) => button(page, "Back to the worksheet").click();

async function describePicture(page: Page, text: string) {
  await button(page, "Picture with no description").first().click();
  await page.getByLabel("What does the picture show?").fill(text);
  await button(page, "Use this description").click();
}

async function openStudentPage(page: Page, press = () => button(page, "See it as the student").click()) {
  if (!(await button(page, "See it as the student").count())) await finish(page);
  const [student] = await Promise.all([page.context().waitForEvent("page"), press()]);
  await student.waitForLoadState();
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

/** Everything this browser holds for the site, as one text. The page may still be writing, and this waits for that. So it also comes before leaving a page right after a change. */
const everything = (page: Page) =>
  page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => Object.assign(request, { onsuccess: () => resolve(request.result), onerror: () => reject(request.error) }));
    const db = await done(indexedDB.open("handout-loud"));
    const stores = await Promise.all(Array.from(db.objectStoreNames, (name) => done(db.transaction(name).objectStore(name).getAll())));
    db.close();
    return JSON.stringify([stores, { ...localStorage }, { ...sessionStorage }], (_, value) => (value instanceof Uint8Array ? `a file of ${value.length} bytes` : value instanceof Map ? [...value] : value));
  });

async function saved(page: Page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
  return { name: download.suggestedFilename(), html: readFileSync(await download.path(), "utf8") };
}

describe("in Chrome", { skip, concurrency: 4, timeout: 110_000 }, () => {
  let server: ReturnType<typeof spawn>;

  before(async () => {
    await build({ root, logLevel: "error" });
    server = spawn(process.execPath, ["server/main.ts"], { cwd: root, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"] });
    const [line] = await once(server.stdout!, "data");
    base = /http:\S+/.exec(String(line))![0];
  });

  after(async () => {
    await browser?.close();
    server.kill("SIGTERM");
    assert.deepEqual(await once(server, "exit"), [0, null]); // it closed by itself, it was not cut off
  });

  test("from the sample to a finished student page, with the keyboard alone", () =>
    visit({}, async (page) => {
      const { keyboard } = page;
      const answer = await page.goto(base);
      // The page carries the same rules as the server's header, for a host that sends none.
      const own = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
      assert.equal(`${own}; frame-ancestors 'none'`, answer!.headers()["content-security-policy"]);

      await tabTo(button(page, "Play this line"));
      await keyboard.press("Enter");
      await button(page, "Play this line").waitFor();
      await tabTo(button(page, "Label the blanks"));
      await keyboard.press("Enter");
      await tabTo(button(page, "Play it again"), "Shift+Tab");
      await keyboard.press("Enter");
      await page.waitForFunction(() => window.spoken.length === 2);
      assert.deepEqual(await page.evaluate(() => window.spoken), ["x equals or x equals", "x equals Question 1, blank 1 of 2, after x equals, edit or x equals Question 1, blank 2 of 2, after or x equals, edit"]);

      await tabTo(button(page, "Try the sample"));
      await keyboard.press("Enter");
      await hasFocus(page.getByRole("heading", { name: "Sample worksheet.docx" }));
      await tabTo(button(page, "Fix the first one"));
      await keyboard.press("Enter");

      const next = async () => {
        await hasFocus(button(page, "Next spot"));
        await keyboard.press("Enter");
      };
      await hasFocus(button(page, "Put in all 8 boxes"));
      await keyboard.press("Enter");
      await next();
      await hasFocus(page.locator("math-field")); // it already holds the math from the file
      const { nodes } = await (await page.context().newCDPSession(page)).send("Accessibility.getFullAXTree");
      const names = nodes.flatMap(({ name, description }) => [name?.value, description?.value]);
      assert.ok(names.includes("The equation: x squared minus 5 x plus 6 equals 0"));
      assert.deepEqual(names.filter((name) => /</.test(name)), []); // the library would read its own markup out
      await keyboard.press("Enter");
      await next();
      await hasFocus(button(page, "Make it a level 2 heading"));
      await keyboard.press("Enter");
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
      assert.equal(await formula.evaluate((box) => `${box.ariaInvalid} ${box.ariaDescribedByElements!.at(-1)!.textContent}`), "true This equation has an empty box. Fill it in or delete it.");
      await keyboard.type("t");
      await empty.waitFor({ state: "detached" });
      assert.equal(await formula.getAttribute("aria-label"), "The equation: v equals d over t"); // what is there now, not what it started with
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish"));
      await page.locator("p[role=status]", { hasText: /^Fixed\. The student now hears: .+ That was the last one\.$/ }).waitFor();
      await tabTo(button(page, "Undo the last change to line 13"));
      await keyboard.press("Enter");
      await hasFocus(page.locator("math-field"));
      await left(page, 1).waitFor();
      await keyboard.type("v=d/t");
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish"));
      await keyboard.press("Enter");
      const ready = page.getByRole("heading", { name: "The student page is ready" });
      await hasFocus(ready);
      await tabTo(button(page, "Back to the worksheet"), "Shift+Tab");
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish")); // where the teacher came from

      await page.reload();
      await left(page, 0).waitFor();
      await page.goto(base); // as if the teacher came back tomorrow
      await tabTo(page.getByRole("link", { name: "Go back to Sample worksheet.docx" }));
      await keyboard.press("Enter");
      await left(page, 0).waitFor();
      await tabTo(button(page, "Finish"));
      await keyboard.press("Enter");
      await hasFocus(ready);
      await tabTo(button(page, "Get the student page"));
      const file = await saved(page);
      assert.match(file.name, /^Sample worksheet \d\d-\d\d-\d\d\.html$/); // two downloads never look like the same file
      await page.getByText(`Saved as ${file.name}.`).waitFor();
      for (const part of [/<th[ >]/, /alt="Distance in meters against time in seconds\."/, /the steep line in Figure 1/, /<mfrac>/, /aria-label="Question 1, blank 2 of 2/]) assert.match(file.html, part);
      assert.doesNotMatch(file.html, /_{3}|<(script|link|img)[^>]+(src|href)="http/);

      await tabTo(button(page, "See it as the student"));
      const student = await openStudentPage(page, () => keyboard.press("Enter"));
      await tabTo(student.locator("main input, main textarea").first());
      assert.equal(await student.evaluate(() => opener), null);
      const stored = () => page.evaluate(() => JSON.stringify(localStorage));
      await student.keyboard.type("two");
      assert.match(await stored(), /two/);
      await tabTo(button(student, "Save my answers"));
      assert.match((await saved(student)).html, /two/);
      assert.doesNotMatch(await stored(), /two/); // the file has it now
      await tabTo(student.locator("main input, main textarea").first(), "Shift+Tab");
      await student.keyboard.type("three");
      await student.close();

      assert.match(await stored(), /three/);
      await tabTo(button(page, "Forget this worksheet"));
      await keyboard.press("Enter");
      await hasFocus(button(page, "Yes, forget it"));
      await canAnswer(page);
      await keyboard.press("Enter");
      await hasFocus(page.getByRole("heading", { name: "Hear your Word worksheet" }));
      await page.goto(`${base}/worksheet`);
      await page.getByRole("heading", { name: "No worksheet is open" }).waitFor();
      assert.equal(await page.getByText("Go back to").count(), 0);
      assert.doesNotMatch(await stored(), /three/);
    }));

  for (const colorScheme of ["light", "dark"] as const) {
    test(`axe finds nothing wrong in ${colorScheme}`, () =>
      visit({ colorScheme, reducedMotion: "reduce" }, async (page) => {
        const check = async (at: Page, name: string) => {
          await at.evaluate(axe);
          const wrong = await at.evaluate(async () => {
            const { violations } = await (window as unknown as { axe: typeof import("axe-core") }).axe.run();
            return violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html.slice(0, 160)}`));
          });
          assert.deepEqual(wrong, [], name);
        };
        await page.goto(base);
        await page.getByRole("heading", { name: "What it does not do" }).scrollIntoViewIfNeeded();
        await page.locator("iframe").waitFor();
        await check(page, "landing");
        await openSample(page);
        await check(page, "worksheet");
        for (const spot of ["Math typed as plain text", "Only looks like a heading", "Picture with no description", "Needs color to follow", "Maybe a picture of an equation"]) {
          await button(page, spot).click();
          await page.locator("form [data-leave]").waitFor();
          await check(page, spot);
          if (spot.startsWith("Picture")) assert.equal(await page.locator("form img").evaluate((picture) => getComputedStyle(picture).backgroundColor), "rgb(255, 255, 255)"); // black lines on a see-through background
        }
        await button(page, "Blank, not heard").first().click();
        await check(page, "a blank");
        await button(page, "Put in all 8 boxes").click();
        await check(page, "after fixing");
        await check(await openStudentPage(page), "student page");
        await check(page, "the end");
        await openFile(page, "Rivers.docx", sheet("Use the red line."));
        await page.goto(base);
        await button(page, "Forget Rivers.docx").click();
        await check(page, "kept worksheets");
        await openFile(page, "Areas.docx", AREAS);
        await button(page, "Choices or parts?").first().click();
        await check(page, "choices or parts");
        await button(page, "Choices, one box").click();
        await button(page, "Same for the 2 others like it").waitFor();
        await check(page, "the same answer for others");
      }));
  }

  for (const width of [320, 375, 768, 1280]) {
    test(`nothing runs off the side at ${width} px`, () =>
      visit({ viewport: { width, height: 800 }, reducedMotion: "reduce" }, async (page) => {
        const check = async (at: Page, name: string) => {
          const over = await at.evaluate(() => ({
            page: document.documentElement.scrollWidth - innerWidth,
            parts: [...document.querySelectorAll("main *, header *, footer *")]
              .filter((part) => {
                const { left, right } = part.getBoundingClientRect();
                const end = part.localName === "p" ? left + part.scrollWidth : right; // a long word can run out of its own paragraph
                return part.checkVisibility() && !part.closest("[inert], .sr-only") && end > innerWidth + 1;
              })
              .map((part) => part.outerHTML.slice(0, 120)),
          }));
          assert.deepEqual(over, { page: 0, parts: [] }, name);
        };
        await page.goto(base);
        await page.getByRole("heading", { name: "What it does not do" }).scrollIntoViewIfNeeded();
        await page.locator("iframe").waitFor();
        await check(page, "landing");
        await openSample(page);
        await check(page, "worksheet");
        for (const spot of ["Math typed as plain text", "Picture with no description"]) {
          await button(page, spot).click();
          await page.locator("form [data-leave]").waitFor();
          await check(page, spot);
        }
        await check(await openStudentPage(page), "student page");
        await openFile(page, `${"Homework_week_12_".repeat(6)}.docx`, sheet("Use the red line."));
        await finish(page);
        await button(page, "Get the student page").click();
        await page.getByText("Saved as Homework").waitFor();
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
      const biology = await openStudentPage(page);
      await biology.getByRole("textbox").last().fill("The mitochondria");
      await openFile(page, "History.docx", sheet("Study the map.", PICTURE, "1. Name a river."));
      const history = await openStudentPage(page);
      await history.getByRole("textbox").last().fill("The Danube");
      await goOn(page);
      await button(page, "Picture with no description").click();
      await page.getByLabel("What does the picture show?").fill("A map of Eur");
      await everything(page);
      await openSample(page);
      await (await openStudentPage(page)).getByRole("textbox").first().fill("Maria Lopez");
      await goOn(page);
      await button(page, "Math typed as plain text").click();
      await button(page, "Leave it as it is").click();
      await everything(page);

      await page.goto(base);
      await goBack(page, "Biology.docx").click();
      await left(page, 1).waitFor(); // the picture is described, and the answer has no box yet
      await page.goto(base);
      await goBack(page, "History.docx").click();
      await button(page, "Picture with no description").click();
      assert.equal(await page.getByLabel("What does the picture show?").inputValue(), "A map of Eur"); // typed, and not used yet
      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await page.getByText(/^1 spot done, last open .+ [AP]M$/).first().waitFor();
      assert.deepEqual(await keptNames(page), ["History.docx", "Biology.docx", "Sample worksheet.docx"]); // the last one that was open comes first

      // Back and forward go to the worksheet that was there, not to the one that was open last.
      await goBack(page, "Biology.docx").click();
      await page.getByRole("heading", { name: "Biology.docx" }).waitFor();
      await page.goBack();
      await page.goBack();
      await page.getByRole("heading", { name: "History.docx" }).waitFor();
      await page.goForward();

      const [tab] = await Promise.all([page.context().waitForEvent("page"), goBack(page, "Biology.docx").click({ modifiers: ["ControlOrMeta"] })]);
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
      assert.match(await everything(page), /Biology.*animal cell.*mitochondria/);
      await page.keyboard.press("Enter");
      await canAnswer(page);
      await page.keyboard.press("Enter");
      await hasFocus(page.getByText("Biology.docx is forgotten."));
      assert.deepEqual(await keptNames(page), ["History.docx", "Sample worksheet.docx"]);
      assert.doesNotMatch(await everything(page), /Biology|animal cell|mitochondria/);
      assert.match(await everything(page), /History.*A map of Eur.*Danube/);

      await button(page, "Try the sample from the start").click(); // it has one place, so trying it often never pushes out real work
      await left(page, 14).waitFor();
      assert.doesNotMatch(await everything(page), /Maria Lopez/); // the next person finds nothing of the one before
      await page.goto(base);
      assert.deepEqual(await keptNames(page), ["Sample worksheet.docx", "History.docx"]);

      // The question comes up under the pointer and the focus. A hasty second click is no answer to it, and neither is a key that is held.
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

      // A student page that was left open writes its answers down once more. They go too, but not the ones in the example on the start page.
      await history.getByRole("textbox").last().fill("The Rhine");
      await page.getByRole("heading", { name: "What it does not do" }).scrollIntoViewIfNeeded();
      await page.frameLocator("iframe").getByRole("textbox").last().fill("One meter per second");
      assert.match(await everything(page), /The Rhine/);
      await page.goto(base);
      await page.waitForFunction(() => localStorage.length === 1);
      assert.match(await everything(page), /One meter per second/);
    }));

  test("the worksheet that the first version kept is still there after the update", () =>
    visit({}, async (page) => {
      const file = sheet("Use the red line.", PICTURE);
      const steps = [{ path: [1], fix: { kind: "describe", part: 0, text: "A river with two bends." }, problem: { code: "picture-no-description", part: 0, why: "" } }];
      await page.route("**/before", (route) => route.fulfill({ contentType: "text/html", body: '<link rel="icon" href="data:,">' }));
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
      await left(page, 2).waitFor();

      const lines = readDocx(file, DOMParser).blocks.map((block) => JSON.stringify(block, (key, value) => (key === "src" ? undefined : value)).length);
      await first({ id: `${Date.UTC(2026, 11, 1, 12)} 0.5`, lines: lines.join(" "), steps });
      await page.getByText("1 spot done, last open Dec 1, 2026").waitFor();
      await goBack(page, "Rivers.docx").click();
      await left(page, 1).waitFor();
      assert.match((await page.locator("ol > li").last().textContent())!, /A river with two bends/);
      await page.reload();
      await left(page, 1).waitFor();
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
      await left(page, 1).waitFor();
      await page.goto(base);
      assert.equal(await page.getByText("This browser keeps 20 worksheets").count(), 0);
      await page.evaluate(async () => {
        const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve) => (request.onsuccess = () => resolve(request.result)));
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
      await openFile(page, `New ${long}`, sheet("Look at the map on the left."));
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
      assert.deepEqual([(await keptNames(page)).length, await page.getByText("This browser keeps 20 worksheets").count()], [20, 0]);
      await openFile(other, "New.docx", sheet("Look at the map on the left."));

      await openFile(page, "Worksheet 3.docx", sheet("Use the red line.")); // it is kept already, so nothing has to go
      await openFile(page, "Worksheet 2.docx", sheet("Name a river.")); // another file with the name of the one that goes
      assert.equal(await page.getByText("The earlier file is still on the start page").count(), 0);
      await page.goto(base);
      await page.getByText("forgets the oldest, Worksheet 4.docx, and its fixes.").waitFor();
      const [first, second, ...rest] = await keptNames(page);
      assert.deepEqual([first, second, rest.length, rest.includes("Worksheet 2.docx")], ["Worksheet 2.docx", "Worksheet 3.docx", 18, false]);
    }));

  test("two worksheets in two tabs each keep their own fixes, and one worksheet in two tabs is never written over", () =>
    visit({}, async (first) => {
      const second = await first.context().newPage();
      await openFile(first, "Biology.docx", sheet("Look at the cell.", PICTURE, ...Array.from({ length: 30 }, (_, i) => `Read part ${i + 1}.`), "Use the red line."));
      await openFile(second, "History.docx", sheet("Study the map.", PICTURE));
      await describePicture(first, "An animal cell.");
      await describePicture(second, "A map of Europe.");
      await Promise.all([first, second].map(everything));
      await first.reload();
      await left(first, 1).waitFor();
      await second.reload();
      await left(second, 0).waitFor();

      await second.getByRole("link", { name: "Handout Loud, start page" }).click();
      await goBack(second, "Biology.docx").click();
      await openNext(second);
      await second.getByLabel(/^Say it without colou?r/).fill("Use the steep line.");
      await second.keyboard.press("Enter");
      await left(second, 0).waitFor();
      await openNext(first);
      await button(first, "Leave it as it is").click();
      const lost = first.getByRole("alert").filter({ hasText: "Another tab opened or forgot this worksheet. Your work here is no longer kept" });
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
      await first.getByRole("alert").filter({ hasText: "The worksheet that was open here is no longer in this browser." }).waitFor();
      assert.deepEqual(await keptNames(first), ["History.docx"]);
    }));

  test("going back while a worksheet is still being opened shows the one that was there", () =>
    visit({}, async (page) => {
      await openFile(page, "Biology.docx", sheet("Look at the cell.", "Use the red line."));
      await openFile(page, "History.docx", sheet("Study the map."));
      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await goBack(page, "Biology.docx").evaluate(async (link: HTMLElement) => {
        const back = () =>
          new Promise((resolve) => {
            addEventListener("popstate", resolve, { once: true });
            history.back();
          });
        link.click();
        while (!document.querySelector("h1")?.textContent.startsWith("Opening")) await new Promise((resolve) => setTimeout(resolve));
        await back(); // to the start page
        await back(); // to History.docx, and the page is held up here until Biology.docx is ready to be shown
        for (const until = performance.now() + 150; performance.now() < until; );
      });
      const title = page.getByRole("heading", { name: "History.docx", exact: true });
      await title.waitFor();
      await page.waitForTimeout(300);
      assert.ok(await title.isVisible());

      // Back in the moment of a change that is not kept, because another tab has that worksheet since. It is only on this screen, so it stays there.
      await page.evaluate(() => history.go(2));
      await openNext(page);
      const other = await page.context().newPage();
      await other.goto(base);
      await goBack(other, "Biology.docx").click();
      await left(other, 1).waitFor();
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
      const file = ["Use the red line.", PICTURE, "Look at the graph on the right."];
      await openFile(page, "Rivers.docx", sheet(...file));
      await describePicture(page, "A river with two bends.");
      await button(page, "Next spot").click();
      await page.getByLabel("Say it without pointing at the page").fill("Look at Figure 1.");
      await page.keyboard.press("Enter");
      await page.locator('[data-stop="2"]').click({ position: { x: 5, y: 5 } }); // the picture, which is described
      await button(page, "Undo the last change to line 2").click();
      await left(page, 2).waitFor();
      await page.locator("ol > li", { hasText: "Look at Figure 1." }).waitFor();
      const field = page.getByLabel("What does the picture show?");
      assert.equal(await field.inputValue(), "A river with two bends."); // to change, not to type again
      await field.fill("A river with three bends.");
      await button(page, "Use this description").click();
      await everything(page);

      await openFile(page, "Rivers.docx", sheet(...file.with(2, "Look at the map on the left."))); // corrected in Word
      await page.getByText("1 of the 2 things you did are put back. The other lines, or the lines around them, have changed. The earlier file is still on the start page, as you left it.").last().waitFor();
      await left(page, 2).waitFor();
      await openFile(page, "Lakes.docx", sheet(...file));
      await left(page, 3).waitFor();
      await page.reload();
      await left(page, 3).waitFor();

      await openFile(page, "Rivers.docx", sheet("Use the blue line.", "Name a river.")); // another worksheet with the same name
      await page.getByText("The earlier file is still on the start page, as you left it.").last().waitFor();
      await left(page, 2).waitFor();
      await openFile(page, "Rivers.docx", sheet(...file));
      await page.getByText("Everything you did is put back.").last().waitFor();
      await left(page, 1).waitFor();
      await page.goto(base);
      await goBack(page, "Lakes.docx").waitFor();
      assert.deepEqual(await keptNames(page), ["Rivers.docx", "Rivers.docx", "Lakes.docx", "Rivers.docx"]);
    }));

  test("leaving one picture leaves only that one, and typed words are kept until they are used", () =>
    visit({}, async (page) => {
      const two = p(words("Compare these.") + image(1, "Picture 1", 4, 3) + image(2, "Picture 2", 4, 3));
      await openFile(page, "Two.docx", Buffer.from(makeDocx(two)));
      await button(page, "Picture with no description").first().click();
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
      await page.getByRole("listitem").filter({ hasText: "What you typed there is not used yet." }).getByRole("button", { name: "Line 1" }).click();
      assert.equal(await field.inputValue(), "Two lines from zero.");
      await button(page, "Use this description").click();
      await finish(page);
      await page.getByRole("heading", { name: "Ready, except for 2 things" }).waitFor(); // the picture that was left as it is, and no box to answer in
      assert.equal(await page.getByText("What you typed there is not used yet.").count(), 0);

      await openFile(page, "Two.docx", Buffer.from(makeDocx(PICTURE + two))); // a picture added above
      await page.getByText("Everything you did is put back.").last().waitFor();
      await left(page, 1).waitFor();
    }));

  test("the Word file has the fixes in it, and names the line it had to leave alone", () =>
    visit({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" }, async (page) => {
      const field = `<w:fldSimple w:instr=" REF q1 ">${words("Look at the graph on the right.")}</w:fldSimple>`; // words that Word fills in again by itself
      const lines = [words("Part B", "<w:b/>"), PICTURE, words("Use the graph on the left: ____."), words("Solve x^2 = 9."), field];
      await openFile(page, "Rivers.docx", Buffer.from(makeDocx(lines.map((line) => (line === PICTURE ? line : p(line))).join(""))));
      const word = button(page, "Get the Word file");
      const reword = async (text: string) => {
        await page.getByLabel("Say it without pointing at the page").fill(text);
        await button(page, "Use these words").click();
      };
      await finish(page);
      await word.click();
      await page.getByText("No Word file was saved, because it would be the same as yours.").waitFor();
      await goOn(page);

      await button(page, "Only looks like a heading").click();
      await button(page, "Make it a level 1 heading").click();
      await describePicture(page, "A river with two bends.");
      await button(page, "Points to a place on the page").first().click();
      await reword("Use Figure 1:"); // the blank after these words stays
      await button(page, "Next spot").click();
      await button(page, "Put in all 2 boxes").click();
      await button(page, "Next spot").click();
      await hasFocus(page.locator("math-field"));
      await button(page, "Use this equation").click();
      await button(page, "Next spot").click();
      await reword("Look at Figure 1.");
      await finish(page);

      const [download] = await Promise.all([page.waitForEvent("download"), word.click()]);
      assert.equal(download.suggestedFilename(), "Rivers fixed.docx");
      const became = page.getByText("Saved as Rivers fixed.docx. Look in your downloads. The fix in this line could not be put into it safely: Line 5.");
      await became.getByRole("button", { name: "Line 5" }).waitFor();
      const seen = await became.evaluate((part) => {
        const { left, bottom } = part.getBoundingClientRect();
        return part.contains(document.elementFromPoint(left + 5, bottom - 5));
      });
      assert.ok(seen, "what became of the file is in view");
      const file = readFileSync(await download.path());
      const xml = strFromU8(unzipSync(file)["word/document.xml"]);
      for (const part of ['<w:pStyle w:val="Heading1"/>', 'descr="A river with two bends."', "<m:sSup>", field]) assert.ok(xml.includes(part), part);
      assert.match(xml.replace(/<[^>]+>/g, ""), /Use Figure 1: ____\./);

      await openFile(page, "Rivers fixed.docx", file);
      await left(page, 3).waitFor(); // the one that was left alone, and the two boxes, which are only on the student page
      await page.getByText("x squared equals 9").first().waitFor();

      await openFile(page, "Rivers.docm", Buffer.from(makeDocx(p(words("Look at the graph on the right."))))); // dropped on the page, a file with macros opens too
      await button(page, "Points to a place on the page").click();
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
      await left(page, 7).waitFor(); // three questions with a) and b), a box for each of them, and the picture
      await tabTo(button(page, "Fix the first one"));
      await keyboard.press("Enter");
      await page.getByText("Are a) and b) choices, or parts to answer one by one?").waitFor();
      const guess = button(page, "Choices, one box");
      await hasFocus(guess);
      await tabTo(button(page, "Parts, a box for each"));
      await keyboard.press("Enter");
      await hasFocus(button(page, "Next spot"));
      await says("Fixed. The student gets a box each for a) and b). 7 left."); // one question less, and one box more
      await tabTo(button(page, "Undo the last change to line 2"));
      await keyboard.press("Enter");
      await hasFocus(guess);
      await keyboard.press("Enter");
      await hasFocus(button(page, "Next spot"));
      await says("Fixed. The student gets one box for a) and b). 6 left.");

      await tabTo(button(page, "Same for the 2 others like it"));
      await keyboard.press("Enter");
      await says("4 left.");
      await hasFocus(button(page, "Next spot"));
      await tabTo(button(page, "Undo"));
      await keyboard.press("Enter");
      await left(page, 6).waitFor();
      await button(page, "Same for the 2 others like it").click();
      await left(page, 4).waitFor();
      await page.locator('[data-stop="5"]').click(); // one of the others, by itself
      await button(page, "Undo the last change to line 5").click();
      await hasFocus(guess);
      await left(page, 5).waitFor();
    }));

  test("the end says what is still missing, and a picture can get a box right after it", () =>
    visit({}, async (page) => {
      const end = (text: string) => page.getByRole("heading", { name: text, exact: true });
      await openFile(page, "Areas.docx", AREAS);
      await button(page, "Choices or parts?").first().click();
      await button(page, "Choices, one box").click();
      await button(page, "Same for the 2 others like it").click();
      await button(page, "Picture with no description").click();
      await button(page, "Leave it as it is").click();
      await finish(page);
      await hasFocus(end("Ready, except for 3 things"));
      assert.deepEqual(await page.locator("#hand-out + ul > li").allTextContents(), [
        'Line 11, "4. Open the valve.": The student has no box to answer in.',
        'Line 12, "graphic": The student hears that there is a picture, but not what it shows.',
        'Line 12, "graphic": The student has no box to answer in.',
      ]);
      await button(page, "Line 12").last().click();
      await page.getByLabel("Answer box for line 12").selectOption("Small box");
      await finish(page);
      await end("Ready, except for 2 things").waitFor();
      const student = await openStudentPage(page);
      assert.equal(await student.locator("img").evaluate((picture) => picture.parentElement!.nextElementSibling!.getAttribute("aria-label")), "Answer to picture 1");
      await button(page, "This line needs no box").click();
      await hasFocus(end("Ready, except for 1 thing"));
      await page.reload();
      await finish(page);
      await button(page, "Line 12").click();
      await button(page, "Undo the last change to line 12").click();
      await button(page, "It is only decoration").click();
      await finish(page);
      await hasFocus(end("The student page is ready"));
      assert.equal(await page.locator("#hand-out + ul").count(), 0);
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
      const photo = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, details.length + 2]), details, jpeg.subarray(2)]);
      const body = p(words("Look.") + image(1, "Garden", 2, 2, "A garden").replace("rIdImg1", "rIdPhoto"));
      await openFile(page, "Garden.docx", Buffer.from(makeDocx(body, [["rIdPhoto", "image", "media/photo.jpg"]], { "word/media/photo.jpg": photo })));
      const student = await openStudentPage(page);
      const [src, width] = await student.locator("img").evaluate((picture: HTMLImageElement) => [picture.src, picture.naturalWidth] as const);
      assert.equal(width, 40);
      assert.doesNotMatch(Buffer.from(src.split(",")[1], "base64").toString("latin1"), /Exif|37 degrees/);
    }));

  test("a file it cannot read gets a plain reason, and a page without voice or storage says so", () =>
    visit(
      {},
      async (page) => {
        const chooser = page.waitForEvent("filechooser", { timeout: 30_000 }); // asked for early, or Chrome may open a real one first
        await page.goto(base);
        await tabTo(button(page, "Choose a Word file"));
        await page.keyboard.press("Enter");
        await (await chooser).setFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
        assert.match((await page.getByRole("alert").textContent())!, /PDF/);
        await hasFocus(button(page, "Choose a Word file"));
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
        await page.getByText("This browser is not keeping Sample worksheet.docx. Opening another worksheet loses it and its fixes.").waitFor();
        await refresh(); // it is nowhere else, so the start page asks as well
        await page.locator("input[type=file]").evaluate((input: HTMLInputElement, file) => {
          const chosen = new DataTransfer();
          chosen.items.add(new File([new Uint8Array(file)], "Rivers.docx"));
          input.files = chosen.files;
          // The page hears of Back right after it began to read the other one, however slow this computer is.
          addEventListener("popstate", () => input.dispatchEvent(new Event("change", { bubbles: true })), { once: true, capture: true });
          history.back();
        }, [...sheet("Use the red line.")]);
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
