// Makes the still pictures of the start page: node scripts/lamp.ts
// The app draws its own sample, that page is laid on a table, and each picture is taken three times: in the evening light without
// domes, under one lamp with the domes up, and in even light after every fix, with the boxes that the app puts in. The words
// under
// the pictures come from the app too. Run it again when the drawn page changes. It needs Chrome, and a Mac for `sips`.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { type Camera, eyeOf, type Light, type Mat } from "./lamp-stage.ts";

const root = join(import.meta.dirname, "..");
const out = join(root, "public/lamp");
const work = mkdtempSync(join(tmpdir(), "handout-loud-lamp-"));

/** The paper is this many units wide, which makes a line of print three units high. */
const WIDE = 126;

/**
 * Laptops and phones have a camera each. `widths` are the files that are saved, so a simple screen loads less than a large, sharp
 * one.
 */
const VIEWS: Record<"wide" | "tall", { size: [number, number]; widths: number[]; camera: Camera }> = {
  wide: {
    size: [3780, 1806],
    widths: [1800, 2880, 3780],
    camera: { x: 60, z: 102.15, far: 170.59, pitch: 36.5, yaw: 22, zoom: 2.5, shift: [0.66, -0.2], blur: 0.35, focus: 168.86 },
  },
  tall: {
    size: [1560, 1416],
    widths: [1170, 1560],
    camera: { x: 30, z: 107.15, far: 333.15, pitch: 52.01, yaw: 19.99, zoom: 6, shift: [0.132, 0.241], blur: 0.2, focus: 327.32 },
  },
};
const LIGHTS: Record<"paper" | "loud" | "fixed", Light> = {
  paper: { lamp: [-260, 420, -108], tint: [0.98, 0.94, 0.87], fill: [0.6, 0.58, 0.545], hard: 2.2, table: 1 },
  loud: { lamp: [-150, 140, 22], tint: [1.84, 1.73, 1.535], fill: [0.3, 0.29, 0.285], hard: 5, table: 0.55 },
  fixed: { lamp: [-160, 620, -40], tint: [0.86, 0.845, 0.805], fill: [0.66, 0.65, 0.622], hard: 2, table: 1 },
};

const server = await createServer({
  root,
  server: { port: Number(process.env.PORT ?? 5452), strictPort: true },
  logLevel: "error",
});
await server.listen();
const base = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ channel: "chrome", args: ["--force-color-profile=srgb"] });

/**
 * Runs in the app. Reads where the domes lie and what is said on one line, then takes away all that is not printed, except the
 * boxes.
 */
function printed() {
  const list = document.querySelector<HTMLElement>("main ol")!;
  const sheet = list.parentElement!;
  const corner = sheet.getBoundingClientRect();
  const box = ({ left, top, width, height }: DOMRect) => ({ x: left - corner.left, y: top - corner.top, w: width, h: height });
  const strips = Array.from(sheet.querySelectorAll(".strip:not(.box)"), (strip) => ({
    look: ["whole", "foot"].find((look) => strip.classList.contains(look)),
    ...box(strip.getBoundingClientRect()),
  }));
  const texts = document.createTreeWalker(sheet.querySelector("[inert] > *")!.shadowRoot!, NodeFilter.SHOW_TEXT);
  const [speed, unit] = ["Speed:", "m/s"].map((find) => {
    while (texts.nextNode()) {
      const { data } = texts.currentNode as Text;
      if (!data.includes(find)) continue;
      const range = document.createRange();
      range.setStart(texts.currentNode, data.indexOf(find));
      range.setEnd(texts.currentNode, data.indexOf(find) + find.length);
      return box(range.getBoundingClientRect());
    }
    throw new Error(`The sample no longer says "${find}".`);
  });
  const line = [...list.children].find((line) => line.textContent.startsWith("Speed:"))!;
  const says = Array.from(line.children, (piece) => ({
    text: piece.querySelector(".sr-only")!.textContent,
    look: piece.querySelector(".box") ? "box" : piece.querySelector("button") ? "gap" : undefined,
  }));
  for (const part of [list, ...list.querySelectorAll<HTMLElement>("*")])
    part.style.visibility = part.matches(".box") ? "visible" : "hidden";
  return {
    corner: { x: corner.x, y: corner.y },
    high: corner.height,
    strips,
    says,
    words: { from: speed.x, to: unit.x + unit.w, y: speed.y + speed.h / 2, blank: (speed.x + speed.w + unit.x) / 2 },
  };
}

const app = await browser.newPage({ viewport: { width: 1280, height: 1300 }, deviceScaleFactor: 8 });
await app.goto(base);
await app.getByRole("button", { name: "Try the sample" }).click();
await app.locator(".strip.over").first().waitFor();
await app.waitForTimeout(2600); // until the last strip has risen
const { corner, high, strips, says, words } = await app.evaluate(printed);
const print = await app.screenshot({ path: join(work, "print.png"), clip: { ...corner, width: 760, height: high } });

// The same worksheet once more, with everything done that the teacher in the film does to it.
await app.evaluate(async () => {
  const load = (path: string) => import(path);
  const { readDocx, linesOf, ready }: typeof import("../web/lib/engine.ts") = await load("/web/lib/engine.ts");
  const { shelf }: typeof import("../web/lib/shelf.ts") = await load("/web/lib/shelf.ts");
  const { fixes }: typeof import("../video/teacher.ts") = await load("/video/teacher.ts");
  await ready;
  const bytes = new Uint8Array(await (await fetch("/sample.docx")).arrayBuffer());
  const steps = [{ path: [], fix: null, boxes: true as const }, ...fixes(bytes)];
  await shelf("readwrite", (works, files) => {
    works.put({ id: "fixed", name: "Fixed.docx", at: Date.now(), lines: linesOf(readDocx(bytes)), steps, drafts: new Map() });
    files.put(bytes, "fixed");
    return () => {};
  });
});
await app.goto(`${base}worksheet#go=fixed`);
await app.locator(".strip.box").first().waitFor();
await app.waitForTimeout(500);
const after = await app.evaluate(printed);
if (after.strips.length) throw new Error(`${after.strips.length} strips of domes are left on the fixed page.`);
// A fix can move the lines a little. "Speed:" stays where it was, so its box comes to lie where the domes were.
const fixed = await app.screenshot({
  path: join(work, "fixed.png"),
  clip: { x: after.corner.x, y: after.corner.y + after.words.y - words.y, width: 760, height: after.high },
});
await app.close();

const unit = WIDE / 760;
/** A mat for every strip of the app. Words that do not help stand on one row, a blank gets two, and a picture as many as fit. In the
 * app the tails of the letters show through that one row. Here they would be hidden, so it lies just below them. */
const mats = strips.map(({ look, x, y, w, h }): Mat => {
  const [deep, rows] = look === "foot" ? [1.5, 1] : [h * unit, look === "whole" ? Math.max(3, Math.round((h * unit) / 4.6)) : 2];
  return {
    x: x * unit,
    z: look === "foot" ? (y + h) * unit - 0.65 : y * unit,
    wide: w * unit,
    deep,
    rows,
    many: Math.max(1, Math.round((w * unit * rows) / deep / 1.16 - 0.4)),
  };
});

/** Where a point of the page is in the picture, from 0 to 1. */
function placeOf([px, py]: [number, number], { size: [width, height], camera }: (typeof VIEWS)["wide"]) {
  const eye = eyeOf(camera);
  const minus = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
  const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const cross = ([a, b, c]: number[], [d, e, f]: number[]) => [b * f - c * e, c * d - a * f, a * e - b * d];
  const unitLong = (a: number[]) => a.map((v) => v / Math.hypot(...a));
  const ahead = unitLong(minus([camera.x, 0, camera.z], eye));
  const right = unitLong(cross(ahead, [0, 1, 0]));
  const to = minus([px * unit, 0, py * unit], eye);
  const scale = camera.zoom / dot(to, ahead);
  const x = 0.5 + ((dot(to, right) * scale + camera.shift[0]) * height) / width;
  const y = 0.5 - dot(to, cross(right, ahead)) * scale - camera.shift[1];
  return [x, y].map((v) => Number(v.toFixed(4)));
}
const scene = Object.fromEntries(
  Object.entries(VIEWS).map(([name, view]) => [
    name,
    {
      blank: placeOf([words.blank, words.y], view),
      from: placeOf([words.from, words.y], view),
      to: placeOf([words.to, words.y], view),
      sheet: [
        [0, 0],
        [760, 0],
        [760, high],
        [0, high],
      ].map(([x, y]) => placeOf([x, y], view)),
    },
  ]),
);
writeFileSync(
  join(root, "web/components/lamp/scene.json"),
  `${JSON.stringify({ ...scene, says: { loud: says, fixed: after.says } }, null, 2)}\n`,
);

const desk = await browser.newPage();
desk.on("pageerror", (problem) => console.error(problem.message));
await desk.route("**/print.png", (route) => route.fulfill({ body: print, contentType: "image/png" }));
await desk.route("**/fixed.png", (route) => route.fulfill({ body: fixed, contentType: "image/png" }));
await desk.goto(`${base}robots.txt`); // any page of this site that is empty enough
mkdirSync(out, { recursive: true });
for (const [name, { size, widths, camera }] of Object.entries(VIEWS)) {
  for (const [light, how] of Object.entries(LIGHTS)) {
    const picture = await desk.evaluate(
      async ({ size: [width, height], camera, how, mats, print, deep, wide }) => {
        const { deskStage, develop } = (await import("/scripts/lamp-stage.ts" as string)) as typeof import("./lamp-stage.ts");
        const canvas = Object.assign(document.createElement("canvas"), { width, height });
        const picture = await createImageBitmap(await (await fetch(print)).blob());
        const done = develop(deskStage(canvas, { picture, wide, deep })(camera, how, mats, 8), width, height);
        const flat = new OffscreenCanvas(width, height);
        flat.getContext("2d")!.putImageData(done, 0, 0);
        const bytes = new Uint8Array(await (await flat.convertToBlob()).arrayBuffer());
        let text = "";
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(text);
      },
      {
        size,
        camera,
        how,
        mats: light === "loud" ? mats : [],
        print: light === "fixed" ? "/fixed.png" : "/print.png",
        deep: (light === "fixed" ? after.high : high) * unit,
        wide: WIDE,
      },
    );
    const png = join(work, `${name}-${light}.png`);
    writeFileSync(png, Buffer.from(picture, "base64"));
    for (const width of widths) {
      if (((width * size[1]) / size[0]) % 2)
        throw new Error(`Chrome shows nothing for a picture with an odd number of rows. Choose another width than ${width}.`);
      const avif = join(out, `${name}-${light}-${width}.avif`);
      // The more points, the less each of them shows. Any lower, and the wood loses its grain and the white paper gets stains.
      const largest = light === "loud" ? "63" : "55"; // the printed page is seen first, so it has to come sooner
      const quality = width > 3000 ? largest : width > 2000 ? "70" : name === "wide" ? "81" : "66";
      execFileSync(
        "sips",
        ["-s", "format", "avif", "-s", "formatOptions", quality, "--resampleWidth", String(width), png, "--out", avif],
        { stdio: "ignore" },
      );
      console.log(`${avif}: ${Math.round(statSync(avif).size / 1024)} KB`);
    }
  }
}
await browser.close();
await server.close();
console.log(`The same pictures without loss are in ${work}`);
