// Two forms that the sample worksheet does not need, in the installed Chrome: a sign that is not said, and a table with a title
// across the top.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, describe, test } from "node:test";
import { serve } from "@hono/node-server";
import { chromium, type Page } from "playwright-core";
import { build } from "vite";
import { image, makeDocx, p, run } from "../core/sample.ts";
import { createApp } from "../server/app.ts";

const browser = await chromium.launch({ channel: "chrome" }).catch((problem) => {
  if (!/is not found|doesn't exist/.test(String(problem))) throw problem;
});
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const button = (page: Page, name: string) => page.getByRole("button", { name });

describe("in Chrome", { skip: !browser && "Google Chrome is not installed, so nothing was checked in a browser." }, () => {
  let server: ReturnType<typeof serve>;

  before(async () => {
    const root = new URL("..", import.meta.url).pathname;
    await build({ root, logLevel: "error" });
    server = serve({ fetch: createApp(`${root}dist`).fetch, port: 0 });
  });

  after(async () => {
    await browser!.close();
    server.close();
  });

  /** Opens a worksheet with this in it, and the form of the first spot with this name. */
  async function openSpot(
    spot: string,
    body: string,
    { colorScheme, width = 1280 }: { colorScheme?: "light" | "dark"; width?: number } = {},
  ) {
    const page = await browser!.newPage({ colorScheme, viewport: { width, height: 800 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(10_000);
    await page.goto(`http://localhost:${(server.address() as { port: number }).port}`);
    await page.locator("input[type=file]").setInputFiles({
      name: "Shapes.docx",
      buffer: Buffer.from(makeDocx(body)),
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    await button(page, spot).first().click();
    return page;
  }

  test("a sign that is not said comes with its words, and one with two meanings offers both", async () => {
    const page = await openSpot(
      "Sign that is not said",
      p(run("Triangle ABC ~ triangle DEF.")) + p(run("If ~p is true, then p is false.")),
    );
    const line = page.getByLabel("Say the sign in words");
    assert.equal(await line.inputValue(), "Triangle ABC is similar to triangle DEF.");
    await button(page, 'Here it means "not"').click();
    assert.equal(await line.inputValue(), "Triangle ABC not triangle DEF.");
    await button(page, 'Here it means "is similar to"').click();
    assert.equal(await line.inputValue(), "Triangle ABC is similar to triangle DEF.");
    await line.fill("Triangle ABC ~ triangle DEF, so all angles are the same.");
    await page.keyboard.press("Enter");
    await page.getByRole("alert").filter({ hasText: 'The line still says "~".' }).waitFor();
    await line.fill("Triangle ABC is similar to triangle DEF, so all angles are the same.");
    await page.keyboard.press("Enter");
    await page.getByText("Triangle ABC is similar to triangle DEF, so all angles are the same.").first().waitFor();
    await button(page, "Next spot").click();
    assert.equal(await line.inputValue(), "If not p is true, then p is false.");
    await page.close();
  });

  test("a minus that is not said becomes the real sign with one press", async () => {
    const page = await openSpot("Minus that is not said", p(run("1. 8 - 3 = ____")));
    await page.getByText('The student hears "8 3 equals". The sign - is not said.').waitFor();
    await button(page, "Make it a minus sign").click();
    await page.getByText("1. 8 minus 3 equals").first().waitFor();
    await button(page, "Minus that is not said").waitFor({ state: "detached" });
    await page.close();
  });

  test("a table with a title across the top offers the row under it", async () => {
    const cell = (text: string, wide = 1) => `<w:tc><w:tcPr><w:gridSpan w:val="${wide}"/></w:tcPr>${p(run(text))}</w:tc>`;
    const rows = [cell("Summer 1914", 2), cell("Month") + cell("Event"), cell("June") + cell("Two shots in Sarajevo")];
    const page = await openSpot(
      "Table with no column names",
      `<w:tbl>${rows.map((cells) => `<w:tr>${cells}</w:tr>`).join("")}</w:tbl>${p("")}`,
    );
    const row = page.getByLabel("Which row names the columns?");
    assert.equal(await row.locator("option:checked").textContent(), "Row 2: Month, Event");
    await button(page, "Use these column names").click();
    await button(page, "Table with no column names").waitFor({ state: "detached" });
    assert.equal(await row.count(), 0);
    await page.close();
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`axe finds nothing wrong with the form for a sign in ${colorScheme}, and nothing runs off a narrow screen`, async () => {
      const address = `https://example.org/${"cell".repeat(20)}`; // a description that is no words, but one long one
      const page = await openSpot(
        "Sign that is not said",
        p(run("How many dots? ●●●●● ●●●●● ●●")) + p(image(1, "Picture 1", 4, 3, address)),
        { colorScheme, width: 320 },
      );
      const { x, width } = (await button(page, 'Here it means "dot dot dot dot dot, dot dot dot dot dot..."').boundingBox())!;
      assert.ok(x + width < 320, `${x + width}`);
      await page.evaluate(axe);
      const wrong = await page.evaluate(async () =>
        (await (window as unknown as { axe: typeof import("axe-core") }).axe.run()).violations.flatMap(({ id, nodes }) =>
          nodes.map(({ html }) => `${id}: ${html.slice(0, 160)}`),
        ),
      );
      assert.deepEqual(wrong, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      await page.close();
    });
  }
});
