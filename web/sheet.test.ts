// The drawn sheet, the band and the list in the installed Chrome. Every strip has to lie on what it is about, after every fix,
// and every way to show a worksheet has to have the same spots.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { image, makeDocx, p, run } from "../core/sample.ts";
import {
  button,
  close,
  finish,
  hasFocus,
  inSight,
  left,
  openFile,
  openNext,
  openSample,
  passesAxe,
  PICTURE,
  sheet,
  skip,
  start,
  strip,
  visit,
} from "./testing.ts";

const SAMPLE = readFileSync(new URL("../public/sample.docx", import.meta.url));

const cell = (content: string) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${content}</w:tc>`;
const table = (...rows: string[][]) =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="12000" w:type="dxa"/></w:tblPr>${rows.map((row) => `<w:tr>${row.map(cell).join("")}</w:tr>`).join("")}</w:tbl>`;
const floating = (text: string) =>
  `<w:r><w:drawing><wp:anchor><wp:docPr id="7" name="Text Box 7"/><wps:wsp><wps:txbx><w:txbxContent>${p(run(text))}</w:txbxContent></wps:txbx></wps:wsp></wp:anchor></w:drawing></w:r>`;
const sectionEnd = (more: string) =>
  p(
    "",
    `<w:sectPr>${more}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`,
  );
/**
 * What is hard to draw: a header, columns with words that go on in the next row, tabs and ruled lines to write on, a table in a
 * table, both wider than the page, and a floating box.
 */
const HARD = Buffer.from(
  makeDocx(
    [
      p(run("Forces")),
      sectionEnd('<w:headerReference w:type="default" r:id="rIdHead"/>'),
      ...[1, 2, 3, 4, 5, 6].map((n) =>
        p(run(`${n}. Look at the green arrow in the picture on the right and say how large it is: ______`)),
      ),
      sectionEnd('<w:type w:val="continuous"/><w:cols w:num="3" w:space="400"/>'),
      p(run("Mass:") + run("\t\t", '<w:u w:val="single"/>') + run(" kg") + floating("Hint: use the blue line.")),
      p(run("7. Explain why the cart slows down.")),
      p(run("_".repeat(60))).repeat(3),
      p(run("Triangle ABC ~ triangle DEF.")),
      table(
        [p(run("Part")), p(run("Drawing"))],
        [p(""), p(image(1, "Picture 1", 2, 1.5))],
        [table([p(run("x")), p(run("y"))], [p(run("1")), p("")]) + p(""), p(run("Circle the red dot."))],
      ),
    ].join(""),
    [["rIdHead", "header", "header1.xml"]],
    {
      "word/header1.xml": `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${p(run("Name: ________ Period: ____"))}</w:hdr>`,
    },
  ),
);
/**
 * Places that are only the rest of the paper, so nothing in the file says where they are: after the last sum, after "Period:" and
 * after "3."
 */
const REST = sheet("1. 7 × 8 =          2. 6 × 9 =", "Name: ________ Period:", "3.", "4.", PICTURE);

/** The most common line of a math sheet: problems side by side, with tabs or spaces between them. Six do not fit in a row. */
const square = (n: number) => run(`${n}) x`) + run("2", '<w:vertAlign w:val="superscript"/>') + run(` = ${n * n}`);
const sums = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}. ${i + 5} + 3 =`);
const SIDE = Buffer.from(
  makeDocx(
    [
      p(run("Solve each one. Show all steps.")),
      p(square(1) + run("\t\t\t\t") + square(2)),
      p([3, 4, 5].map(square).join(run("      "))),
      p(run(sums(6, 9).join("\t"))),
      p(run(sums(10, 15).join("        "))),
      p(run("16. Name a gas.\t17. Name a liquid.")),
      PICTURE,
    ].join(""),
  ),
);

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const level = (n: number, format: string, text: string, more = "") =>
  `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${format}"/>${more}<w:lvlText w:val="${text}"/></w:lvl>`;
const item = (n: number, text: string) => p(run(text), `<w:numPr><w:ilvl w:val="${n}"/><w:numId w:val="1"/></w:numPr>`);
/**
 * What the drawn page has to be told: room without a line, numbers that go on in the next section, a dark head row as Word 2007
 * wrote it, and an empty text box.
 */
const TOLD = Buffer.from(
  makeDocx(
    [
      p(run("Name: ____ Period:")),
      p(run("Teacher:")),
      ...[
        item(0, "Rivers"),
        item(1, "What is a river?"),
        item(1, "What is a lake?"),
        item(0, "Weather"),
        item(1, "What is rain?"),
      ],
      table([p(run("Metal"))], [p(run("Iron, ") + run("Fe", '<w:color w:val="FFFFFF"/>'))])
        .replace("TableGrid", "Dark")
        .replace("</w:tblPr>", '<w:tblLook w:val="0420"/></w:tblPr>'),
      p(
        run("Show your work in the box.") +
          floating("").replace(
            "<wps:wsp>",
            '<wps:wsp><wps:spPr><a:prstGeom xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" prst="rect"/></wps:spPr>',
          ),
      ),
      p(run("Look at the red dot.")),
      p(run("Wear goggles."), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>'),
    ].join(""),
    [["rIdN", "numbering", "numbering.xml"]],
    {
      "word/numbering.xml": `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">${level(0, "upperLetter", "Section %1")}${level(1, "decimal", "%2.", '<w:lvlRestart w:val="0"/>')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${level(0, "bullet", "\uF0B7")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
      "word/styles.xml": `<w:styles ${W}><w:style w:type="table" w:styleId="Dark"><w:tblStylePr w:type="firstRow"><w:rPr><w:color w:val="FFFFFF"/></w:rPr><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="1F3864"/></w:tcPr></w:tblStylePr></w:style></w:styles>`,
    },
  ),
);

/** A picture that the words of two questions flow around. It ends beside the second one, so it is not the end of the first. */
const FLOWS = Buffer.from(
  makeDocx(
    [
      p(
        run("7. What does the ramp tell you about the cart?") +
          image(1, "Picture 1", 2.6, 0.5)
            .replace(
              "<wp:inline ",
              '<wp:anchor simplePos="0" relativeHeight="1" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1" ',
            )
            .replace(
              "<wp:extent",
              '<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent',
            )
            .replace("<wp:docPr", '<wp:wrapSquare wrapText="bothSides"/><wp:docPr')
            .replace("</wp:inline>", "</wp:anchor>"),
      ),
      p(run("8. Maria says, “A big cart always rolls faster.” Do you agree?")),
    ].join(""),
  ),
);

/** Does something to the worksheet, and waits until the page is drawn again. */
async function redrawn(page: Page, act: () => Promise<void>) {
  await page.locator("[inert] > *").evaluate((old: HTMLElement) => void (old.dataset.old = ""));
  await act();
  await page.locator("[inert] > [data-old]").waitFor({ state: "detached" });
}

/** Mends the open spot in the shortest way that counts, or leaves it where only Word can mend it. */
async function mend(page: Page) {
  const form = page.locator("form");
  const words = form.locator("textarea");
  if (await words.count()) await words.fill((await words.inputValue()) ? "Read Figure 1." : "Two lines that start at zero.");
  if (await form.locator("[data-equation]").count()) {
    await hasFocus(page.locator("math-field"));
    await page.keyboard.type(" ");
    if (await page.getByText("Type / for a fraction").count()) await page.keyboard.type("v=d/t");
  }
  await form.locator("[type=submit], [data-leave]").first().click();
}

/** What is wrong with the strips: one that covers other words than its name says, or lies beside the paper or on another one. */
const misplaced = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector("[inert]")!;
    const drawn = host.firstElementChild!.shadowRoot!;
    const paper = host.parentElement!.getBoundingClientRect();
    const letters: { letter: string; x: number; y: number }[] = [];
    const texts = document.createTreeWalker(drawn, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (texts.nextNode()) {
      const node = texts.currentNode as Text;
      for (let i = 0; i < node.length && !node.parentElement!.closest("style"); i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const { left, right, top, bottom } = range.getBoundingClientRect();
        letters.push({ letter: node.data[i], x: (left + right) / 2, y: top + (bottom - top) * 0.7 });
      }
    }
    /** Signs are said in words, so only what is the same in both is compared. */
    const bare = (text: string) => text.replace(/\b(?:plus|minus|equals|slash)\b|[^\p{L}\p{N}]/gu, "");
    const strips = Array.from(document.querySelectorAll("[data-spot]"), (button) => ({
      name: button.ariaLabel!,
      look: button.className,
      rects: Array.from([button, ...button.querySelectorAll(".strip")], (part) => part.getBoundingClientRect()),
    }));
    const wrong = strips.flatMap(({ name, look, rects }, i) => {
      const under = bare(
        letters
          .filter(({ x, y }) => rects.some(({ left, right, top, bottom }) => x > left && x < right && y > top && y < bottom))
          .map(({ letter }) => letter)
          .join(""),
      );
      const words = /\bfoot\b/.test(look) && !/Empty cell/.test(name) ? bare(name.split(", ")[0]) : "";
      const inside = rects.every(
        ({ left, right, top, bottom, width, height }) =>
          width > 6 &&
          height > 6 &&
          left > paper.left - 60 &&
          right < paper.right + 3 &&
          top > paper.top - 1 &&
          bottom < paper.bottom + 1,
      );
      const others = strips
        .slice(i + 1)
        .filter((other) =>
          rects.some((a) =>
            other.rects.some(
              (b) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 9,
            ),
          ),
        );
      return [
        !/\bwhole\b/.test(look) && under !== words && `${name}: covers "${under}"`,
        !inside && `${name}: not on the paper`,
        ...others.map((other) => `${name}: lies on ${other.name}`),
      ].filter((fault) => fault !== false);
    });
    return [
      ...wrong,
      ...[...drawn.querySelectorAll("img")].filter(({ naturalWidth }) => !naturalWidth).map(() => "A picture is not shown."),
    ];
  });

const namesOf = (page: Page) =>
  page.locator("[data-spot]").evaluateAll((strips) => strips.map((strip) => strip.ariaLabel ?? strip.textContent!.trim()));
const NARROW = { width: 320, height: 640 };
/** The list is there instead of the sheet. */
const listed = (page: Page) => page.locator("[inert]").waitFor({ state: "detached" });

/** The control with the focus, if any of it is out of the window, or lies under something else. */
const hidden = (page: Page) =>
  page.evaluate(() => {
    const own = document.activeElement!;
    const { left, right, top, bottom, height } = own.getBoundingClientRect();
    const seen = [top + 3, bottom - 3].filter((y) => {
      const on = document.elementFromPoint((left + right) / 2, y);
      return on && (own.contains(on) || on.contains(own));
    });
    return own === document.body || seen.length === 2 || (seen.length && height > innerHeight / 2)
      ? ""
      : `${own.ariaLabel ?? own.textContent} at ${Math.round(top)} to ${Math.round(bottom)}`;
  });

/** How much of what the screen shows there is yellow. `reader` is an empty page, which may look into a picture. */
async function yellow(what: Locator, reader: Page) {
  await what.evaluate((element) => element.scrollIntoView({ block: "center" }));
  return reader.evaluate(
    async (png) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const canvas = new OffscreenCanvas(picture.width, picture.height).getContext("2d")!;
      canvas.drawImage(picture, 0, 0);
      const { data } = canvas.getImageData(0, 0, picture.width, picture.height);
      const pixels = Array.from({ length: data.length / 4 }, (_, i) => data.subarray(4 * i, 4 * i + 3));
      return pixels.filter(([red, green, blue]) => red > 200 && green > 150 && blue < 120).length / pixels.length;
    },
    (await what.screenshot()).toString("base64"),
  );
}

describe("the sheet in Chrome", { skip, concurrency: 3, timeout: 110_000 }, () => {
  before(start);
  after(close);

  for (const [name, file, count] of [
    ["Motion.docx", SAMPLE, 14],
    ["Forces.docx", HARD, 29],
    ["Sums.docx", REST, 7],
    ["Told.docx", TOLD, 8],
    ["Ramp.docx", FLOWS, 3],
    ["Quadratics.docx", SIDE, 23],
  ] as const) {
    test(`every strip lies on what it is about, from the first to the last fix in ${name}`, () =>
      visit({}, async (page) => {
        await openFile(page, name, file);
        await left(page, count).waitFor();
        await page.locator("[data-spot]").first().waitFor();
        assert.deepEqual(await misplaced(page), []);
        assert.equal((await namesOf(page)).length, count);
        for (let last = ""; !(await left(page, 0).count());) {
          await openNext(page);
          last = (await page.locator("[data-spot][aria-expanded=true]").getAttribute("aria-label"))!;
          await redrawn(page, () => mend(page));
          assert.deepEqual(await misplaced(page), [], `after ${last}`);
        }
        await page.locator(".domes:not(header *)").filter({ visible: true }).first().waitFor({ state: "detached" }); // yellow is only left in the name
        assert.ok(await page.locator(".strip.box").count());
      }));
  }

  for (const width of [1366, 1024]) {
    test(`problems side by side are on the page once at ${width}, and each has a box beside it that an answer fits in`, () =>
      visit({ viewport: { width, height: 800 } }, async (page) => {
        await openFile(page, "Quadratics.docx", SIDE);
        await redrawn(page, () => button(page, "Do these 22").click());
        const { labels, boxes } = await page.evaluate(() => {
          const drawn = document.querySelector("[inert]")!.firstElementChild!.shadowRoot!.querySelector("section")!;
          const letters: { letter: string; right: number; left: number; y: number }[] = [];
          const texts = document.createTreeWalker(drawn, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          while (texts.nextNode()) {
            const node = texts.currentNode as Text;
            for (let i = 0; i < node.length; i++) {
              range.setStart(node, i);
              range.setEnd(node, i + 1);
              const { left, right, top, bottom } = range.getBoundingClientRect();
              if (node.data[i].trim()) letters.push({ letter: node.data[i], left, right, y: (top + bottom) / 2 });
            }
          }
          const boxes = Array.from(document.querySelectorAll(".strip.box"), (box) => {
            const { left, right, top, bottom, width } = box.getBoundingClientRect();
            const row = letters.filter(({ y }) => y > top - 4 && y < bottom + 2);
            const under = row.filter((one) => one.right > left + 1 && one.left < right - 1).map(({ letter }) => letter);
            const [before] = row
              .filter((one) => one.right <= left + 1 && one.right > left - 12)
              .sort((a, b) => b.right - a.right);
            return { top: Math.round(top), wide: width >= 40, under: under.join(""), after: before?.letter };
          });
          return { labels: drawn.textContent!.match(/\d+(?=[.)] )/g)!.map(Number), boxes };
        });
        assert.deepEqual(
          labels,
          Array.from({ length: 17 }, (_, i) => i + 1),
        );
        assert.deepEqual(
          boxes.filter(({ wide, under }) => !wide || under),
          [],
        );
        assert.equal(boxes.map(({ after }) => after).join(""), "14965==========..");
        assert.deepEqual(
          [...Map.groupBy(boxes, ({ top }) => top).values()].map((row) => row.length),
          [2, 3, 4, 3, 3, 2],
        );
      }));
  }

  test("the same math twice on one line is two strips, and each is decided on its own", () =>
    visit({}, async (page) => {
      await openFile(page, "Twice.docx", sheet("1. Solve x^2 = 16. How many answers does x^2 = 16 have? ____"));
      await left(page, 3).waitFor();
      const math = strip(page, "Math typed as plain text");
      await math.nth(1).click();
      assert.deepEqual([await page.locator("form").count(), await misplaced(page)], [1, []]);
      await redrawn(page, () => button(page, "Leave it as it is").click());
      await left(page, 2).waitFor();
      await math.click();
      await hasFocus(page.locator("math-field"));
      await redrawn(page, () => button(page, "Use this equation").click());
      await left(page, 1).waitFor();
      assert.deepEqual(await misplaced(page), []);
    }));

  test("the list has the same spots, on a small screen and when the page cannot be drawn", () =>
    visit({}, async (page) => {
      await openFile(page, "Forces.docx", HARD);
      await page.locator("[data-spot]").first().waitFor();
      const names = await namesOf(page);
      await page.setViewportSize(NARROW);
      await listed(page);
      assert.deepEqual(await namesOf(page), names);
      await page.addInitScript(() => (Element.prototype.attachShadow = () => assert.fail("not today")));
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.reload();
      await page.getByText("The page could not be drawn.").waitFor();
      assert.deepEqual(await namesOf(page), names);
    }));

  for (const colorScheme of ["light", "dark"] as const) {
    test(`axe finds nothing wrong with the list and its forms in ${colorScheme}`, () =>
      visit({ colorScheme, reducedMotion: "reduce", viewport: NARROW }, async (page) => {
        for (const [name, file] of [
          ["Forces.docx", HARD],
          ["Motion.docx", SAMPLE],
        ] as const) {
          await openFile(page, name, file);
          await passesAxe(page, name);
          const kinds = new Set(
            (await namesOf(page)).map((spot) =>
              spot!
                .replace(/, line \d+$/, "")
                .split(", ")
                .at(-1)!,
            ),
          );
          for (const kind of kinds) {
            await button(page, new RegExp(`(^|, )${kind.replace("?", "\\?")}(, line|$)`))
              .first()
              .click();
            await page.locator("form").waitFor();
            await page.getByText("Getting the formula field.").waitFor({ state: "detached" });
            await passesAxe(page, `${name}, ${kind}`);
          }
        }
      }));
  }

  for (const colorScheme of ["light", "dark"] as const) {
    test(`a contrast theme in ${colorScheme} shows every dome, every word on domes, and which line is read`, () =>
      visit({ colorScheme, forcedColors: "active", reducedMotion: "reduce" }, async (page) => {
        await openSample(page);
        await strip(page, "red line, Needs color to follow").click(); // so the band has such words too
        await page.keyboard.press("Escape");
        const reader = await page.context().newPage();
        for (const one of await page.locator("[data-spot]").all())
          assert.ok((await yellow(one, reader)) > 0.15, (await one.getAttribute("aria-label"))!);
        await page.setViewportSize(NARROW);
        await listed(page);
        assert.deepEqual(
          await page
            .locator(".domes.foot")
            .evaluateAll((words) =>
              words
                .filter((one) => getComputedStyle(one).color !== getComputedStyle(one.closest("p")!).color)
                .map((one) => one.textContent),
            ),
          [],
        );
        const bars = await page
          .locator("[data-stop]")
          .evaluateAll((lines) => lines.map((line) => getComputedStyle(line).borderLeftColor));
        assert.equal(bars.filter((bar) => bar !== bars[0]).length, 1);
      }));
  }

  test("where the column covers the end of a line, going to that line brings it out, and a short line lets the sheet go back", () =>
    visit({ viewport: { width: 960, height: 700 }, reducedMotion: "reduce" }, async (page) => {
      await openFile(page, "Cells.docx", sheet(`Name: ${"_".repeat(26)} Date: ${"_".repeat(18)} Period: ____`, "Read this."));
      const period = strip(page, "Blank, not heard").nth(2);
      await period.waitFor();
      const left = () => page.locator(".sheet").evaluate((sheet) => sheet.getBoundingClientRect().left);
      const atRest = await left();
      assert.equal(await inSight(period), false);
      await page.locator('[data-stop="1"]').click({ position: { x: 9, y: 9 } }); // on "Name"
      assert.ok(await inSight(period));
      await page.locator('[data-stop="2"]').click();
      assert.equal(await left(), atRest);
      await page.keyboard.press("ArrowUp");
      assert.ok(await inSight(period));
      // All of this line is under the column, and it is the current one from the start. Its bar on the track brings it out.
      await openFile(
        page,
        "Fox.docx",
        Buffer.from(makeDocx(p(run("Name: ________"), '<w:jc w:val="right"/>') + p(run("Read this.")))),
      );
      const name = strip(page, "Blank, not heard");
      await name.waitFor();
      assert.equal(await inSight(name), false);
      await page.getByRole("slider", { name: "Line" }).click({ position: { x: 9, y: 20 } });
      assert.ok(await inSight(name));
    }));

  for (const viewport of [{ width: 1280, height: 800 }, { width: 960, height: 600 }, NARROW, { width: 320, height: 200 }]) {
    test(`Tab reaches every spot at ${viewport.width} by ${viewport.height}, and what has the focus is in view`, () =>
      visit({ viewport, reducedMotion: "reduce" }, async (page) => {
        await openFile(page, "Forces.docx", HARD);
        await page.locator("[data-spot]").first().waitFor();
        const names = new Set(await namesOf(page));
        await hasFocus(page.getByRole("heading", { name: "Forces.docx" }));
        do {
          await page.keyboard.press("Tab");
          assert.equal(await hidden(page), "");
          names.delete(
            await page.evaluate(() => document.activeElement!.ariaLabel ?? document.activeElement!.textContent!.trim()),
          );
        } while (await page.evaluate(() => document.activeElement !== document.body));
        assert.deepEqual([...names], []);

        // What is opened comes into view from wherever the page stands, and so does its strip when it is closed again.
        const toTheEnd = () => page.evaluate(() => scrollTo(0, document.body.scrollHeight));
        await toTheEnd();
        await button(page, "Next spot").evaluate((next: HTMLElement) => next.click()); // the press of the test tool would scroll by itself
        await hasFocus(button(page, "Leave it as it is"));
        assert.equal(await hidden(page), "");
        if (viewport.width >= 900)
          assert.ok(
            await page.locator("[data-spot][aria-expanded=true]").evaluate((strip) => strip.getBoundingClientRect().top >= 0),
          );
        await toTheEnd();
        await page.keyboard.press("Escape");
        await hasFocus(strip(page, "Not heard, in the file's header"));
        assert.equal(await hidden(page), "");
      }));
  }

  test("a worksheet that is one tall cell of a table stands still when a strip is pressed", () =>
    visit({ reducedMotion: "reduce" }, async (page) => {
      await openFile(page, "Stations.docx", Buffer.from(makeDocx(table([p(run("What do you see? ________")).repeat(60)]))));
      const one = page.locator("[data-spot]").nth(40);
      await one.scrollIntoViewIfNeeded();
      const before = await one.boundingBox();
      await one.click();
      await hasFocus(page.locator("form"));
      assert.deepEqual(await one.boundingBox(), before);
    }));

  test("the drawn page has the numbers that are heard, and the colors that decide what is heard", () =>
    visit({}, async (page) => {
      await openFile(page, "Told.docx", TOLD);
      await page.locator("[data-spot]").first().waitFor();
      const seen = await page.evaluate(() => {
        const drawn = document.querySelector("[inert]")!.firstElementChild!.shadowRoot!;
        const last = (list: string) => Number(list.split(" ").at(-1));
        const items = [...drawn.querySelectorAll("p[class*=docx-num]")];
        const bullet = getComputedStyle(items.pop()!, "::before").content;
        const numbers = items.map(
          (p) => last(getComputedStyle(p).counterSet) + last(getComputedStyle(p, "::before").counterIncrement),
        );
        const colors = [...drawn.querySelectorAll("td")]
          .slice(0, 2)
          .map((cell) => [
            getComputedStyle(cell).backgroundColor,
            getComputedStyle([...cell.querySelectorAll("span")].at(-1)!).color,
          ]);
        return { numbers, colors, bullet };
      });
      assert.deepEqual(seen.numbers, [1, 1, 2, 2, 3]);
      assert.match(seen.bullet, /•/); // the letter that Word uses is only in its font Symbol
      assert.deepEqual(seen.colors, [
        ["rgb(31, 56, 100)", "rgb(255, 255, 255)"],
        ["rgba(0, 0, 0, 0)", "rgb(255, 255, 255)"],
      ]);
    }));

  test("the styles in a file change its own sheet and nothing around it", () =>
    visit({ reducedMotion: "reduce" }, async (page) => {
      /** docx-preview writes the name of a typeface into a style as it stands. */
      const typeface = (name: string) =>
        Buffer.from(
          makeDocx(p(run("1. The speed is ____ m/s.")), [["rIdT", "theme", "theme/theme1.xml"]], {
            "word/theme/theme1.xml": `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:fontScheme><a:majorFont><a:latin typeface="${name}"/></a:majorFont></a:fontScheme></a:themeElements></a:theme>`,
          }),
        );
      const look = async (name: string) => {
        await openFile(page, "Speed.docx", typeface(name));
        await page.locator("[data-spot]").first().waitFor();
        return Promise.all([
          page.screenshot({ clip: { x: 0, y: 0, width: 1280, height: 70 } }),
          page.locator("[data-spot]").screenshot(),
        ]);
      };
      const [header, domes] = await look("Arial");
      const [under] = (await look("x; } :host { z-index: 9 !important } .y { color: red")).slice(1);
      assert.ok(under.equals(domes), "the domes are gone");
      const [covered] = await look(
        "x; } :host { position: fixed !important; inset: 0 !important; transform: none !important; z-index: 9 !important; background: red !important } .y { color: red",
      );
      assert.ok(covered.equals(header), "the file lies over the header");
    }));

  test("the arrow keys go from line to line, and Tab goes on from there", () =>
    visit({}, async (page) => {
      await openSample(page);
      await page.locator("[data-spot]").first().waitFor();
      for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowDown");
      await hasFocus(page.locator('[data-stop="9"][aria-current]'));
      await page.getByText("Line 9 of 15.").waitFor();
      await page.keyboard.press("Tab");
      await hasFocus(button(page, "graphic, Picture with no description, line 9"));
      await page.keyboard.press("Enter");
      await hasFocus(page.getByLabel("What does the picture show?"));
      await page.keyboard.type("Two lines ");
      await page.keyboard.press("ArrowUp"); // in a field, the keys belong to the field
      await page.keyboard.press("Escape");
      await hasFocus(button(page, "graphic, Picture with no description, line 9"));
      await page.getByText("Line 9 of 15.").waitFor();
      await page.keyboard.press("Enter");
      assert.equal(await page.getByLabel("What does the picture show?").inputValue(), "Two lines ");
      await page.keyboard.press("Escape");
      for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowDown");
      await page.getByText("Line 15 of 15.").waitFor();
      await openNext(page); // from here on there is none, so it starts at the top again
      await page.getByText("Line 9 of 15.").waitFor();
    }));

  test("the band shows every line while it is read, and a press on the track goes on from there", () =>
    visit({}, async (page) => {
      await openSample(page);
      await page.locator("[data-spot]").first().waitFor();
      const cut = page.locator("section[aria-label=Listen] p[data-on]");
      assert.equal(await cut.count(), 0, "the first line fits");
      await page.keyboard.press("Space");
      await button(page, "Pause").waitFor();
      await page.locator("section[aria-label=Listen] .reading").waitFor();
      const track = page.getByRole("slider", { name: "Line" });
      const { x, y, width, height } = (await track.boundingBox())!;
      await page.mouse.click(x + width - 2, y + height / 2);
      await button(page, /^Play from line 15/).waitFor();
      const spoken = await page.evaluate(() => window.spoken);
      assert.equal(spoken[0], "heading level 1, Motion Practice");
      assert.equal(spoken.at(-1), "row 4, Time (s), column 1, 2, Distance (m), column 2, blank");
      assert.equal(
        await track.getAttribute("aria-valuetext"),
        "Line 15, row 4: row 4, Time (s), column 1, 2, Distance (m), column 2, blank",
      );
      await strip(page, "red line, Needs color to follow").click();
      await cut.waitFor(); // question 3 is longer than the band, and its edge says so
    }));

  test("the track is still there for a packet of thirty pages", () =>
    visit({}, async (page) => {
      await openFile(
        page,
        "Packet.docx",
        Buffer.from(makeDocx(Array.from({ length: 300 }, (_, i) => p(run(`${i + 1}. From ____ to ____ and back.`))).join(""))),
      );
      const painted = await page
        .getByRole("slider", { name: "Line" })
        .evaluate(
          (track) =>
            Array.from(track.querySelectorAll(":scope > * > *")).reduce(
              (sum, part) => sum + part.getBoundingClientRect().width,
              0,
            ) / track.clientWidth,
        );
      assert.ok(painted > 0.4, `${Math.round(100 * painted)} percent of it is painted, the rest is gaps`);
    }));

  test("the ways back lead to where it was", () =>
    visit({}, async (page) => {
      await openSample(page);
      await strip(page, "Blank, not heard").first().click();
      await redrawn(page, () => button(page, "Put in all 8 boxes").click());
      await left(page, 6).waitFor();
      await redrawn(page, () => button(page, "Undo").click());
      await hasFocus(button(page, "Put in all 8 boxes")); // the question is open again
      await left(page, 14).waitFor();
      await finish(page);
      await page.getByText(/^The other \d+$/).click(); // a long list opens on request
      await button(page, "Line 13").click();
      await hasFocus(page.locator("math-field"));
      const { y, height } = (await strip(page, "Maybe a picture of an equation").boundingBox())!;
      const band = (await page.locator("section[aria-label=Listen]").boundingBox())!;
      assert.ok(y >= 0 && y + height <= band.y, `the picture is at ${y} to ${y + height}, and the band starts at ${band.y}`);
    }));

  test("on a phone, the field for an equation comes up above the band", () =>
    visit({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }, async (page) => {
      await openSample(page);
      await strip(page, "Maybe a picture of an equation").click();
      const field = page.getByLabel("The equation in plain text");
      await hasFocus(field);
      assert.ok(await inSight(field), "something covers the field");
    }));
});
