/*
 * What the browser tests share: the built page on the real server, the installed Chrome, and a stand-in for the voice.
 * Headless Chrome has no voices of its own, so what is checked is what would be said, not how it sounds.
 */
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { type Browser, type BrowserContextOptions, chromium, type Frame, type Locator, type Page } from "playwright-core";
import { build } from "vite";
import { image, makeDocx, p, run as words } from "../core/sample.ts";

declare global {
  interface Window {
    spoken: string[];
  }
}

let browser: Browser | undefined;
/** Why nothing can be checked on this computer, if that is so. */
export let skip: string | false = false;
try {
  browser = await chromium.launch({ channel: "chrome" });
} catch (problem) {
  if (!/is not found|doesn't exist/.test(String(problem))) throw problem;
  skip = "Google Chrome is not installed, so nothing was checked in a browser.";
}

let server: ChildProcess;
/** The address of the page. */
export let base = "";

/** Builds the site and starts its server. */
export async function start() {
  const root = new URL("..", import.meta.url).pathname;
  await build({ root, logLevel: "error" });
  server = spawn(process.execPath, ["server/main.ts"], {
    cwd: root,
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [line] = await once(server.stdout!, "data");
  base = /http:\S+/.exec(String(line))![0];
}

export async function close() {
  await browser?.close();
  server.kill("SIGTERM");
  assert.deepEqual(await once(server, "exit"), [0, null]); // it closed by itself, it was not cut off
}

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
        if (!i) line.onstart?.({} as SpeechSynthesisEvent);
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
export async function visit(
  options: BrowserContextOptions,
  run: (page: Page) => Promise<void>,
  prepare: () => void = standInVoice,
) {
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

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
/** The strips of domes with this name. The rows of the column have the same names. */
export const strip = (page: Page, name: string | RegExp) => button(page, name).and(page.locator("[data-spot]"));
export const hasFocus = (target: Locator) => target.and(target.page().locator(":focus-within")).waitFor();
/** Whether its first and its last line can be seen, with nothing over them. */
export const inSight = (target: Locator) =>
  target.evaluate((part) => {
    const { left, right, top, bottom } = part.getBoundingClientRect();
    return [top + 3, bottom - 3].every((y) => part.contains(document.elementFromPoint((left + right) / 2, y)));
  });

/** Presses Tab until the wanted control has the focus, the way someone without a mouse gets there. */
export async function tabTo(target: Locator, key = "Tab") {
  for (let i = 0; i < 90; i++) {
    await target.page().keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  assert.fail(`${key} never reached ${target}`);
}

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

/** Fails when axe finds something wrong. `name` says where. */
export async function passesAxe(page: Page | Frame, name: string) {
  await page.evaluate(axe);
  const wrong = await page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); // until then a button may still have its old color
    const { violations } = await (window as unknown as { axe: typeof import("axe-core") }).axe.run();
    return violations.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html.slice(0, 160)}`));
  });
  assert.deepEqual(wrong, [], name);
}

export async function openSample(page: Page) {
  await page.goto(base);
  await button(page, "Try the sample").click();
  await page.locator("ol > li").first().waitFor();
}

export const PICTURE = p(image(1, "Picture 1", 4, 3));
/** A worksheet with these lines. */
export const sheet = (...lines: string[]) =>
  Buffer.from(makeDocx(lines.map((line) => (line === PICTURE ? line : p(words(line)))).join("")));
export const docx = (name: string, buffer: Buffer) => ({
  name,
  buffer,
  mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
});

export async function openFile(page: Page, name: string, file: Buffer) {
  await page.goto(base);
  await page.locator("input[type=file]").setInputFiles(docx(name, file));
  await page.getByRole("heading", { name }).waitFor();
}

/** What the band says is left. */
export const left = (page: Page, count: number) =>
  page.getByText(new RegExp(`(^|\\s)${count === 1 ? "1 spot" : `${count || "No"} spots`} left\\.`));
/** Opens the next spot for the teacher. */
export const openNext = (page: Page) => button(page, "Next spot").click();
/** Goes to the end. An open form has the column to itself, so it is closed first. */
export async function finish(page: Page) {
  await page.keyboard.press("Escape");
  await button(page, /^Finish/)
    .first()
    .click();
}
