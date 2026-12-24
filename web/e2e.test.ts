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
import { type Browser, type BrowserContextOptions, chromium, type Locator, type Page } from "playwright-core";
import { build } from "vite";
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

async function describePicture(page: Page, text: string) {
  await button(page, "Picture with no description").first().click();
  await page.getByLabel("What does the picture show?").fill(text);
  await button(page, "Use this description").click();
}

/** Reloads once the last change is kept. That takes the browser a few milliseconds, and only a test is faster. */
async function reload(page: Page) {
  await page.evaluate(() => new Promise<void>((kept) => {
    const request = indexedDB.open("handout-loud");
    request.onsuccess = () => (request.result.transaction("desk").objectStore("desk").get("steps").onsuccess = () => kept()); // it waits for the ones before it
  }));
  await page.reload();
}

async function openStudentPage(page: Page, press = () => button(page, "See it as the student").click()) {
  const [student] = await Promise.all([page.context().waitForEvent("page"), press()]);
  await student.waitForLoadState();
  return student;
}

async function saved(page: Page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
  return { name: download.suggestedFilename(), html: readFileSync(await download.path(), "utf8") };
}

describe("in Chrome", { skip, concurrency: true, timeout: 55_000 }, () => {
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
      await tabTo(button(page, /spots? to fix/));
      await keyboard.press("Enter");

      const next = async () => {
        await hasFocus(button(page, "Next spot")); // on the line that was just fixed, which stays in view
        await keyboard.press("Enter");
      };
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
      await hasFocus(page.getByLabel("Say it without colour"));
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
      await next();
      await hasFocus(button(page, "Use these column names"));
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish"));
      await page.locator("p[role=status]", { hasText: /^Fixed\. The student now hears: .+ That was the last spot\.$/ }).waitFor();
      await keyboard.press("Enter");
      const ready = page.getByRole("heading", { name: "The student page is ready" });
      await hasFocus(ready);

      await tabTo(button(page, /^Undo the last change/).last(), "Shift+Tab");
      await keyboard.press("Enter");
      await hasFocus(button(page, "Use these column names"));
      await button(page, "1 spot to fix").waitFor();
      await keyboard.press("Enter");
      await hasFocus(button(page, "Finish"));

      await reload(page);
      await ready.waitFor();
      await page.goto(base); // as if the teacher came back tomorrow
      await tabTo(page.getByRole("link", { name: "Go back to Sample worksheet.docx" }));
      await keyboard.press("Enter");
      await ready.waitFor();
      await tabTo(button(page, "Get the student page").first());
      const file = await saved(page);
      assert.match(file.name, /^Sample worksheet \d\d-\d\d-\d\d\.html$/); // two downloads never look like the same file
      await page.getByText(`Saved as ${file.name}.`).last().waitFor();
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
        for (const spot of ["Math typed as plain text", "Only looks like a heading", "Picture with no description", "Needs colour to follow", "Maybe a picture of an equation", "Table with no column names"]) {
          await button(page, spot).click();
          await page.locator("ol form [data-leave]").waitFor();
          await check(page, spot);
          if (spot.startsWith("Picture")) assert.equal(await page.locator("ol form img").evaluate((picture) => getComputedStyle(picture).backgroundColor), "rgb(255, 255, 255)"); // black lines on a see-through background
        }
        await button(page, "After").click();
        await check(page, "after fixing");
        await check(await openStudentPage(page), "student page");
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
              .filter((part) => part.checkVisibility() && !part.closest("[inert], .sr-only") && part.getBoundingClientRect().right > innerWidth + 1)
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
        for (const spot of ["Math typed as plain text", "Picture with no description", "Table with no column names"]) {
          await button(page, spot).click();
          await page.locator("ol form [data-leave]").waitFor();
          await check(page, spot);
        }
        await check(await openStudentPage(page), "student page");
        await openFile(page, "Areas.docx", AREAS);
        await button(page, "Choices or parts?").first().click();
        await check(page, "choices or parts");
        await button(page, "Choices, one box").click();
        await button(page, "Same for the 2 others like it").waitFor();
        await check(page, "the same answer for others");
      }));
  }

  test("two worksheets in two tabs never get each other's fixes", () =>
    visit({}, async (first) => {
      const second = await first.context().newPage();
      await openFile(first, "Biology.docx", sheet("Look at the cell.", PICTURE, "1. Which part makes energy?"));
      await openFile(second, "History.docx", sheet("Study the map.", PICTURE));
      await describePicture(first, "An animal cell.");
      await first.getByText("so this browser no longer keeps your work here").waitFor();

      await second.reload();
      await second.getByRole("heading", { name: "History.docx" }).waitFor();
      await button(second, "1 spot to fix").waitFor();
      await describePicture(second, "A map of Europe.");
      await reload(second);
      await second.getByRole("heading", { name: "The student page is ready" }).waitFor();
      await first.reload();
      await first.getByRole("alert").filter({ hasText: "The worksheet that was open here was not kept" }).waitFor();

      // Forgotten in one tab is forgotten, also when another tab has the same worksheet open since.
      await first.getByRole("link", { name: "Go back to History.docx" }).click();
      await first.getByRole("heading", { name: "History.docx" }).waitFor();
      await reload(first);
      await first.getByRole("heading", { name: "The student page is ready" }).waitFor();
      await button(second, "Forget this worksheet").click();
      await button(second, "Yes, forget it").click();
      await second.getByRole("heading", { name: "Hear your Word worksheet" }).waitFor();
      await first.reload();
      await first.getByRole("heading", { name: "No worksheet is open" }).waitFor();
    }));

  test("a fix belongs to one line of one file, and comes back when that file is opened again", () =>
    visit({}, async (page) => {
      const file = ["Use the red line.", PICTURE, "Look at the graph on the right."];
      await openFile(page, "Rivers.docx", sheet(...file));
      await describePicture(page, "A river with two bends.");
      await button(page, "Next spot").click();
      await page.getByLabel("Say it without pointing at the page").fill("Look at Figure 1.");
      await page.keyboard.press("Enter");
      await button(page, "Undo the last change to line 2").click();
      await button(page, "2 spots to fix").waitFor();
      await page.getByText("Look at Figure 1.").last().waitFor();
      const field = page.getByLabel("What does the picture show?");
      assert.equal(await field.inputValue(), "A river with two bends."); // to change, not to type again
      await field.fill("A river with three bends.");
      await button(page, "Use this description").click();

      await openFile(page, "Rivers.docx", sheet(...file.with(2, "Look at the map on the left."))); // corrected in Word
      await page.getByText("1 of the 2 things you did are put back.").last().waitFor();
      await button(page, "2 spots to fix").waitFor();
      await openFile(page, "Lakes.docx", sheet(...file));
      await button(page, "3 spots to fix").waitFor();
      await reload(page);
      await button(page, "3 spots to fix").waitFor();
    }));

  test("leaving one picture leaves only that one, and typed words are kept until they are used", () =>
    visit({}, async (page) => {
      const two = p(words("Compare these.") + image(1, "Picture 1", 4, 3) + image(2, "Picture 2", 4, 3));
      await openFile(page, "Two.docx", Buffer.from(makeDocx(two)));
      await button(page, "Picture with no description").first().click();
      await button(page, "Leave it as it is").click();
      const field = page.getByLabel("What does the picture show?");
      await hasFocus(field);
      await field.fill("Two lines from zero.");
      await button(page, "1 spot to fix").click();
      assert.equal(await field.inputValue(), "Two lines from zero.");

      await page.getByRole("link", { name: "Handout Loud, start page" }).click();
      await page.getByRole("link", { name: "Go back to Two.docx" }).click();
      await button(page, "1 spot to fix").click();
      assert.equal(await field.inputValue(), "Two lines from zero.");
      const asked = page.waitForEvent("dialog"); // before a refresh throws the words away
      await page.evaluate(() => void setTimeout(() => location.reload()));
      await (await asked).dismiss();

      let files = 0;
      page.on("download", () => files++);
      await button(page, "Get the student page").first().click();
      await page.getByText("What you typed here is not used yet.").last().waitFor();
      await field.fill("Two lines, both from zero."); // typed after the warning, so it takes a new one
      await button(page, "Get the student page").first().click();
      await page.getByText("What you typed here is not used yet.").last().waitFor();
      assert.equal(files, 0);
      await button(page, "Use this description").click();
      await Promise.all([page.waitForEvent("download"), button(page, "Get the student page").first().click()]);

      await openFile(page, "Two.docx", Buffer.from(makeDocx(PICTURE + two))); // a picture added above
      await page.getByText("Everything you did is put back.").last().waitFor();
      await button(page, "1 spot to fix").waitFor();
    }));

  test("one answer about a) and b) can go for every question like it, and undo takes it back", () =>
    visit({}, async (page) => {
      const { keyboard } = page;
      const boxes = () => page.locator("ol > li select").evaluateAll((menus) => menus.map((menu) => (menu as HTMLSelectElement).value).join(""));
      await openFile(page, "Areas.docx", AREAS);
      await tabTo(button(page, "4 spots to fix"));
      await keyboard.press("Enter");
      await page.getByText("Are a) and b) choices, or parts to answer one by one?").waitFor();
      const guess = button(page, "Choices, one box");
      await hasFocus(guess);
      await tabTo(button(page, "Parts, a box for each"));
      await keyboard.press("Enter");
      await hasFocus(button(page, "Next spot"));
      assert.equal(await boxes(), "001100100100"); // the title, three questions with two lines each, the step and the picture
      await tabTo(button(page, "Undo the last change to line 2"), "Shift+Tab");
      await keyboard.press("Enter");
      await hasFocus(guess);
      await keyboard.press("Enter");
      await hasFocus(button(page, "Next spot"));
      assert.equal(await boxes(), "000100100100");

      await tabTo(button(page, "Same for the 2 others like it"));
      await keyboard.press("Enter");
      await page.locator("p[role=status]", { hasText: "Fixed, and so are the 2 others like it. 1 left to fix." }).waitFor();
      await hasFocus(button(page, "Next spot"));
      await tabTo(button(page, "Undo the 2 others"), "Shift+Tab");
      await keyboard.press("Enter");
      await button(page, "3 spots to fix").waitFor();
      await button(page, "Same for the 2 others like it").click();
      await button(page, "1 spot to fix").waitFor();
      await button(page, "Undo the last change to line 5").click(); // one of the others, by itself
      await hasFocus(guess);
      await button(page, "2 spots to fix").waitFor();
    }));

  test("the end says what is still missing, and a picture can get a box right after it", () =>
    visit({}, async (page) => {
      const end = (text: string) => page.getByRole("heading", { name: text, exact: true });
      await openFile(page, "Areas.docx", AREAS);
      await end("4 spots are not fixed yet").waitFor();
      await button(page, "Choices or parts?").first().click();
      await button(page, "Choices, one box").click();
      await button(page, "Same for the 2 others like it").click();
      await button(page, "Next spot").click();
      await button(page, "Leave it as it is").click();
      await hasFocus(end("Ready, except for 3 things"));
      assert.deepEqual(await page.locator("#finish + ul > li").allTextContents(), [
        'Line 11, "4. Open the valve.": The student has no box to answer in.',
        'Line 12, "graphic": The student hears that there is a picture, but not what it shows.',
        'Line 12, "graphic": The student has no box to answer in.',
      ]);
      await page.getByLabel("Answer box for line 12").selectOption("Small box");
      await end("Ready, except for 2 things").waitFor();
      const student = await openStudentPage(page);
      assert.equal(await student.locator("img").evaluate((picture) => picture.parentElement!.nextElementSibling!.getAttribute("aria-label")), "Answer to picture 1");
      await button(page, "This line needs no box").click();
      await hasFocus(end("Ready, except for 1 thing"));
      await reload(page);
      await end("Ready, except for 1 thing").waitFor();
      await button(page, "Undo the last change to line 12").click();
      await button(page, "It is only decoration").click();
      await button(page, "Finish").click();
      await hasFocus(end("The student page is ready"));
      assert.equal(await page.locator("#finish + ul").count(), 0);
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
        const chooser = page.waitForEvent("filechooser"); // asked for early, or Chrome may open a real one first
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
      },
      () => {
        Object.defineProperty(window, "speechSynthesis", { value: undefined });
        Object.defineProperty(window, "indexedDB", { value: undefined });
      },
    ));
});
