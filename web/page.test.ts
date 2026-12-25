/*
 * The student page as it leaves the built site: sealed in a frame under the site's own rules, and handed out again after a
 * correction.
 * The site is built into a folder of its own, so this can run next to the other tests.
 */
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { serve } from "@hono/node-server";
import { DOMParser } from "@xmldom/xmldom";
import { type Browser, chromium, type Page } from "playwright-core";
import { build } from "vite";
import { startSpeech } from "../core/listen.ts";
import { toPage } from "../core/page.ts";
import { readDocx } from "../core/read-docx.ts";
import { makeDocx, p, run } from "../core/sample.ts";
import { createApp } from "../server/app.ts";

const root = new URL("..", import.meta.url).pathname;
let browser: Browser | undefined;
let skip: string | false = false;
try {
  browser = await chromium.launch({ channel: "chrome" });
} catch (problem) {
  if (!/is not found|doesn't exist/.test(String(problem))) throw problem;
  skip = "Google Chrome is not installed, so nothing was checked in a browser.";
}

describe("the student page, from the built site", { skip, timeout: 110_000 }, () => {
  const folder = mkdtempSync(join(tmpdir(), "handout-site-"));
  let server: ReturnType<typeof serve>;
  let base = "";

  before(async () => {
    await startSpeech();
    await build({ root, logLevel: "error", build: { outDir: folder, emptyOutDir: true } });
    server = serve({ fetch: createApp(folder).fetch, port: 0 });
    await once(server, "listening");
    base = `http://localhost:${(server.address() as { port: number }).port}`;
  });
  after(async () => {
    await browser?.close();
    server.close();
    rmSync(folder, { recursive: true, force: true });
  });

  test("in a sealed frame it runs under the rules of the site, with its own typeface, and gives the answers as text", async () => {
    const page = await browser!.newPage();
    const [wrong, asked]: [string[], string[]] = [[], []];
    page.on("console", (message) => message.type() === "error" && wrong.push(message.text()));
    page.on("pageerror", (error) => wrong.push(error.message));
    page.on(
      "request",
      (request) => !/^data:/.test(request.url()) && !request.url().startsWith(base) && asked.push(request.url()),
    );
    await page.goto(`${base}/worksheet`);
    const html = toPage(readDocx(new Uint8Array(readFileSync(join(root, "public/sample.docx"))), DOMParser), "Sample.docx");
    await page.evaluate((html) => {
      const frame = Object.assign(document.createElement("iframe"), {
        title: "Student page",
        srcdoc: html,
        width: 800,
        height: 600,
      });
      frame.setAttribute("sandbox", "allow-scripts");
      document.body.replaceChildren(frame);
    }, html);

    const student = page.frameLocator("iframe");
    const count = student.locator("#count");
    await count.filter({ hasText: "Answered: 0 of" }).waitFor(); // the script runs
    const { typeface, button } = await student.locator("#get").evaluate(async (get) => {
      await document.fonts.ready;
      return {
        typeface: Array.from(document.fonts, ({ family, status }) => `${family} ${status}`),
        button: getComputedStyle(get).minHeight,
      };
    });
    assert.deepEqual([typeface, button], [["Atkinson Hyperlegible Next loaded"], "44px"]);

    await student.locator("[data-q]").first().fill("Ada");
    await student.locator("[data-q]").last().fill("3");
    await count.filter({ hasText: "Answered: 2 of" }).waitFor();
    await student.getByRole("button", { name: "Get my answers ready" }).press("Enter");
    assert.match(await student.getByLabel("Your answers as text").inputValue(), /^.+\n\nName: Ada\n[^]*: 3$/);
    await student.getByRole("button", { name: "Copy" }).press("Enter");
    await student.getByText("Copied. Now paste it into Classroom or an email.").waitFor();
    assert.deepEqual([wrong, asked], [[], []]);
    await page.close();
  });

  test("handed out again after a correction, it brings in every answer that was typed, each at its own question", async () => {
    const context = await browser!.newContext();
    const [teacher, student] = [await context.newPage(), await context.newPage()];
    const press = (name: string | RegExp) => teacher.getByRole("button", { name }).first().click();
    const handOut = async (name: string) => {
      await press(/^Finish/);
      const [file] = await Promise.all([teacher.waitForEvent("download"), press("Save the page for the student")]);
      await file.saveAs(join(folder, name));
      await student.goto(pathToFileURL(join(folder, name)).href);
    };
    const box = (page: Page, name: RegExp) => page.locator("main").getByRole("textbox", { name });

    await teacher.goto(base);
    const sheet = makeDocx(
      ["1. Use the red line to find the speed. ____ m/s", "2. Why is that cart faster? ____"]
        .map((line) => p(run(line)))
        .join(""),
    );
    await teacher
      .locator("input[type=file]")
      .setInputFiles({ name: "Speed.docx", mimeType: "application/octet-stream", buffer: Buffer.from(sheet) });
    await teacher.getByRole("heading", { name: "Speed.docx" }).waitFor();
    await handOut("first.html");
    await box(student, /^Answer to 1/).fill("3");
    await box(student, /^Answer to 2/).fill("It has a bigger motor.");

    await press("Back to the sheet");
    await press("red line, Needs color to follow");
    await teacher.getByLabel("Say it without color").fill("1. Use the steep line to find the speed. ");
    await teacher.keyboard.press("Enter");
    await handOut("second.html");
    assert.equal(await box(student, /^Answer to 2/).inputValue(), "");
    await student.getByRole("button", { name: "Bring them in" }).click();
    await student.getByText("Answers to questions that changed are at the end of the page.").waitFor();
    assert.equal(
      await box(student, /^Answer to 1/)
        .first()
        .inputValue(),
      "",
    );
    assert.equal(await box(student, /^Answer to 2/).inputValue(), "It has a bigger motor.");
    assert.equal(
      await student
        .locator("#earlier")
        .getByRole("textbox", { name: 'Question 1, "Use the red line to find the speed' })
        .inputValue(),
      "3",
    );
    await context.close();
  });
});
