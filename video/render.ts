// Films the real app one frame at a time, so the picture is the same however busy this computer is.
//   npm run build                first, because it films the built app
//   npm run film                 makes film.mp4 and film.srt, in a few minutes
//   npm run film lamp light      films those scenes again and keeps the last version of the others
//   npm run film look light      makes a sheet of stills from the scene called "light"
// To add your voice, record yourself reading film.srt, save it here as voice.m4a, and make the film again.
// VITE_DIVISION="High school division" prints that line at the start, VITE_ADDRESS="..." prints a web address at the end.
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { chromium, type Locator, type Page } from "playwright-core";
import { build } from "vite";
import { createApp } from "../server/app.ts";
import type { Cue } from "./kit.ts";
import { printed } from "./paper.ts";
import { CELL, quiz } from "./quiz.ts";

const FPS = Number(process.env.FPS ?? 60);
/** Drawn this many times larger, then shrunk, so slow camera moves do not shimmer. */
const SCALE = Number(process.env.SCALE ?? 2);
const AT_ONCE = Number(process.env.AT_ONCE ?? 4);
const PORT = Number(process.env.PORT ?? 8940);
const START = new Date("2027-01-13T18:30:00-08:00");
const here = import.meta.dirname;
const work = join(tmpdir(), "handout-loud-film");
const looking = process.argv[2] === "look";
const only = process.argv.slice(looking ? 3 : 2);

const kept = join(work, "clips");
await mkdir(kept, { recursive: true });
await build({
  root: here,
  base: "/film/",
  logLevel: "warn",
  build: { outDir: join(work, "page"), emptyOutDir: true, rolldownOptions: { input: join(here, "film.html") } },
});

const frames = new Map<string, Buffer>();
const waiting = new Map<string, (frame: Buffer) => void>();
const clips = new Map<string, Buffer>();

const papers = new Map<string, Awaited<ReturnType<typeof printed>>>();

const web = new Hono();
web.get("/paper/:name", (c) => c.body(new Uint8Array(papers.get(c.req.param("name"))!.picture)));
web.get("/paper/:name/places", (c) => c.json(papers.get(c.req.param("name"))!.places));
web.get("/frame/:scene/:n", async (c) => {
  const id = `${c.req.param("scene")}/${c.req.param("n")}`;
  const frame = frames.get(id) ?? (await new Promise<Buffer>((resolve) => waiting.set(id, resolve)));
  frames.delete(id);
  return c.body(new Uint8Array(frame));
});
// A film arrives in pieces: Chrome hands each one to the test driver as text, which has a size limit.
web.put("/clip/:scene/:piece", async (c) => {
  const { scene, piece } = c.req.param();
  const before = piece === "0" ? [] : [clips.get(scene)!];
  clips.set(scene, Buffer.concat([...before, Buffer.from(await c.req.arrayBuffer())]));
  return c.body(null, 204);
});
web.get("/clip/:scene", (c) => c.body(new Uint8Array(clips.get(c.req.param("scene"))!)));
web.get("/voice", (c) => {
  const file = ["voice.m4a", "voice.mp3", "voice.wav"].map((f) => join(here, f)).find(existsSync);
  return file ? c.body(new Uint8Array(readFileSync(file))) : c.notFound();
});
web.get("/words/:scene", async (c) => c.json(JSON.parse(await readFile(join(kept, `${c.req.param("scene")}.json`), "utf8"))));
web.get("/voices/:clip", async (c) => c.body(new Uint8Array(await readFile(join(here, "voice", c.req.param("clip"))))));
web.get("/quiz.docx", async (c) => c.body(new Uint8Array(await other)));
web.use(
  "/film/*",
  serveStatic({ root: relative(process.cwd(), join(work, "page")), rewriteRequestPath: (path) => path.replace(/^\/film/, "") }),
);
web.route("/", createApp(join(here, "../dist")));
// The app forbids being framed. The film is the one place that needs to.
const outer = new Hono();
outer.use(async (c, next) => {
  await next();
  c.res.headers.delete("Content-Security-Policy");
  c.res.headers.delete("X-Frame-Options");
});
outer.route("/", web);
const server = serve({ fetch: outer.fetch, port: PORT });

// A sealed page gets a process of its own, and there Chrome forgets the size of the pretended screen (seen in Chrome 159).
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--hide-scrollbars", "--force-color-profile=srgb", "--disable-features=IsolateSandboxedIframes"],
});
const url = `http://localhost:${PORT}/film/film.html`;

/** The other worksheet, with its picture. */
const other = (async () => {
  const page = await browser.newPage({ viewport: { width: 900, height: 480 } });
  await page.setContent(`<body style="margin:0">${CELL}`);
  const file = quiz(await page.screenshot());
  await page.close();
  return file;
})();

/** Filming has no speakers, so the app gets a voice that keeps time like the recorded one and notes what it said and when. */
function voice(lines: Record<string, { text: string; seconds: number; marks: number[] }>) {
  let run = 0;
  let last: Cue | undefined;
  const film = window.top!;
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => [{ name: "eSpeak NG", lang: "en-US", localService: true, default: true }],
    cancel() {
      run++;
      if (last) last.to = Math.min(last.to!, film.now - last.at);
      last = undefined;
    },
    speak(line: SpeechSynthesisUtterance) {
      const mine = ++run;
      const entry = Object.entries(lines).find(([, { text }]) => text === line.text.replace(/\s+/g, " ").trim());
      if (!entry) return console.error(`The film has no voice for: ${line.text}`);
      const [clip, { seconds, marks }] = entry;
      film.cues.push((last = { clip: clip as Cue["clip"], at: film.now, to: seconds }));
      line.onstart?.({} as SpeechSynthesisEvent);
      [...line.text.matchAll(/\S+/g)].forEach(({ index }, i) =>
        setTimeout(
          () => mine === run && line.onboundary?.({ name: "word", charIndex: index } as SpeechSynthesisEvent),
          marks[i] * 1000,
        ),
      );
      setTimeout(() => mine === run && line.onend?.({} as SpeechSynthesisEvent), (seconds + 0.3) * 1000);
    },
  });
  Object.defineProperty(window, "speechSynthesis", { value: synth });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    value: function (this: { text: string }, text: string) {
      this.text = text;
    },
  });
}
const lines = JSON.parse(await readFile(join(here, "voice/lines.json"), "utf8"));

interface Plan {
  name: string;
  length: number;
}
const list = await browser.newPage();
await list.goto(url);
const all = await list.evaluate<Plan[]>("scenes");
const chosen = all.filter((s) => !only.length || only.includes(s.name));
if (!chosen.length) throw new Error(`No scene with that name. There are: ${all.map((s) => s.name).join(", ")}`);

/** The paper on the desk is a picture of the app's own page, so the camera can go from one to the other. */
async function print() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1600 }, deviceScaleFactor: 8 });
  await page.goto(`http://localhost:${PORT}/`);
  await page.getByRole("button", { name: "Try the sample" }).first().click();
  await page.locator("button.strip").first().waitFor();
  await page.waitForTimeout(2600); // until the last strip has risen
  papers.set("before", await printed(page));

  // The same page when the light is on again: mended, and with the answer that was typed in the dark.
  await page.goto(url);
  await page.goto(`http://localhost:${PORT}${await page.evaluate<string>("kept('question 3')")}`);
  const down = async (until: Locator) => {
    for (let line = 0; line < 20 && !(await until.isVisible()); line++) await page.keyboard.press("ArrowDown");
  };
  await page.locator("button.strip").first().waitFor();
  const off = page.getByRole("button", { name: /^Do question 3 with the light off/ });
  await down(off);
  await off.click();
  await page.getByRole("button", { name: "Turn the voice off" }).click();
  await down(page.getByRole("textbox"));
  await page.keyboard.type("1.5");
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: /^You answered question 3/ }).waitFor();
  await page.waitForTimeout(1200);
  papers.set("after", await printed(page));
  await page.close();
}
await print();

interface Words {
  lines: [from: number, to: number, text: string][];
  cues: Cue[];
}

async function film({ name, length }: Plan) {
  const began = performance.now();
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: looking ? 1 : SCALE,
    timezoneId: "America/Los_Angeles",
    locale: "en-US",
    colorScheme: "light",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load/.test(m.text()) && console.log(`${name}: ${m.text()}`));
  await context.addInitScript(voice, lines);
  await page.clock.install({ time: START });
  await page.goto(`${url}#${name}`);
  await page.waitForFunction("window.ready", undefined, { polling: 100, timeout: 40_000 });
  await page.clock.pauseAt(await page.evaluate("Date.now() + 3000"));
  await page.evaluate("settle()");
  for (const inner of page.frames().filter((frame) => frame.parentFrame())) {
    const [has, needs] = [
      await inner.evaluate(() => innerWidth),
      await (await inner.frameElement()).evaluate((frame) => (frame as HTMLElement).clientWidth),
    ];
    if (has !== needs) throw new Error(`${name}: a page in the app is drawn for a window ${has} pixels wide, not ${needs}`);
  }
  const devtools = await context.newCDPSession(page);
  const shoot = async () => {
    const { data } = await devtools.send("Page.captureScreenshot", {
      format: "jpeg",
      quality: looking ? 80 : 96,
      optimizeForSpeed: true,
    });
    return Buffer.from(data, "base64");
  };

  const count = Math.round(length * FPS);
  const stills: { t: number; picture: Buffer }[] = [];
  const every = Number(process.env.EVERY ?? 1);
  let was: { x: number; y: number; down: boolean; typed?: string } = { x: -1, y: -1, down: false };
  for (let n = 0; n < count; n++) {
    const t = n / FPS;
    const now = await page.evaluate<typeof was | null>(`draw(${t})`);
    const acts = now && (now.down !== was.down || now.typed !== was.typed);
    if (now) {
      if (now.x !== was.x || now.y !== was.y) await page.mouse.move(now.x, now.y);
      if (now.down && !was.down) await page.mouse.down();
      if (!now.down && was.down) await page.mouse.up();
      for (const key of now.typed?.slice(was.typed?.length) ?? "")
        await (key === "\t" ? page.keyboard.press("Tab") : page.keyboard.type(key));
      was = now;
    }
    await page.clock.runFor(Math.round(((n + 1) * 1000) / FPS) - Math.round((n * 1000) / FPS));
    if (acts) await page.evaluate(`draw(${t})`); // the camera looks at what the press opened
    await page.evaluate("follow()");
    if (looking) {
      // Skipping most pictures runs faster than real time, and reading a file needs real time.
      if (["chair", "press", "sentence", "other", "hand", "again"].includes(name))
        await new Promise((done) => setTimeout(done, 15));
      if (Math.floor(t / every) !== Math.floor((n - 1) / FPS / every) || n === count - 1)
        stills.push({ t, picture: await shoot() });
      continue;
    }
    const picture = await shoot();
    const id = `${name}/${n}`;
    const hand = waiting.get(id);
    if (hand) hand(picture);
    else frames.set(id, picture);
  }
  await writeFile(join(kept, `${name}.json`), await page.evaluate<string>("JSON.stringify({ lines, cues })"));
  await context.close();
  console.log(`${name}: ${length} s, filmed in ${((performance.now() - began) / 1000).toFixed(0)} s`);
  if (looking) await sheet(name, stills);
}

/** Stills side by side, to check a scene at a glance. */
async function sheet(name: string, stills: { t: number; picture: Buffer }[]) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 400 } });
  await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${process.env.COLUMNS_ ?? 3},1fr);gap:6px;background:#000;font:600 15px sans-serif;color:#fff}img{width:100%;display:block}figure{margin:0;position:relative}b{position:absolute;left:6px;top:4px;background:#000a;padding:1px 6px}</style>
    ${stills.map(({ t, picture }) => `<figure><img src="data:image/jpeg;base64,${picture.toString("base64")}"><b>${t.toFixed(1)}</b></figure>`).join("")}`);
  const file = join(process.env.LOOK ?? work, `film-${name}.jpg`);
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 80 });
  await page.close();
  console.log(file);
}

/** Turns one scene's frames into video while they are still being filmed. */
async function encode({ name, length }: Plan) {
  const page: Page = await browser.newPage();
  await page.goto(`${url}#encode`);
  await page.evaluate(`encodeScene(${JSON.stringify(name)}, ${Math.round(length * FPS)}, ${FPS})`);
  await writeFile(join(kept, `${name}.mp4`), clips.get(name)!);
  await page.close();
}

const queue = [...chosen];
await Promise.all(
  Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    for (let scene = queue.shift(); scene; scene = queue.shift()) {
      await Promise.all([film(scene), looking ? null : encode(scene)]);
    }
  }),
);

if (!looking) {
  for (const { name } of all.filter((s) => !clips.has(s.name))) clips.set(name, await readFile(join(kept, `${name}.mp4`)));
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(`${url}#encode`);
  await page.evaluate("finish()");
  await writeFile(join(here, "film.mp4"), clips.get("film")!);
  console.log(`film.mp4, ${(clips.get("film")!.length / 1e6).toFixed(1)} MB`);

  // Subtitles for wherever the film is uploaded. Without the lines in brackets they are also a script for a narrator.
  const stamp = (t: number) => new Date(t * 1000).toISOString().slice(11, 23).replace(".", ",");
  let start = 0;
  const titles: string[] = [];
  for (const { name, length } of all) {
    const words = JSON.parse(await readFile(join(kept, `${name}.json`), "utf8")) as Words;
    const said = words.cues.map(({ clip, at, from = 0, to = lines[clip].seconds }): Words["lines"][number] => {
      const { text, marks } = lines[clip] as { text: string; marks: number[] };
      return [
        at,
        at + to - from + 0.4,
        `[Reading voice: ${text
          .split(" ")
          .filter((_, i) => marks[i] >= from && marks[i] < to)
          .join(" ")}]`,
      ];
    });
    for (const [from, to, text] of [...words.lines, ...said].sort((a, b) => a[0] - b[0])) {
      titles.push(`${titles.length + 1}\n${stamp(start + from)} --> ${stamp(start + to)}\n${text}\n`);
    }
    start += length;
  }
  await writeFile(join(here, "film.srt"), titles.join("\n"));
}
await browser.close();
server.close();
