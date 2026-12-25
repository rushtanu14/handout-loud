import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

/** Stands in for the browser's voice, so the rules around it can be checked without any sound. */
const synth = Object.assign(new EventTarget(), {
  voices: [] as object[],
  spoken: [] as (SpeechSynthesisUtterance & { onstart(): void; onend(): void; onerror(): void })[],
  prompt: true,
  cancelled: 0,
  getVoices: () => synth.voices,
  speak(line: (typeof synth.spoken)[0]) {
    synth.spoken.push(line);
    if (synth.prompt) line.onstart();
  },
  cancel: () => void synth.cancelled++,
});
const page = new EventTarget();
Object.assign(globalThis, {
  window: globalThis,
  speechSynthesis: synth,
  addEventListener: page.addEventListener.bind(page),
  SpeechSynthesisUtterance: class {
    text: string;
    constructor(text: string) {
      this.text = text;
    }
  },
});
const online = { name: "Google US English", lang: "en-US", localService: false, default: true };
const french = { name: "Thomas", lang: "fr-FR", localService: true, default: true };
const english = { name: "Samantha", lang: "en-US", localService: true, default: false };
const arrive = (...voices: object[]) => {
  synth.voices = voices;
  synth.dispatchEvent(new Event("voiceschanged"));
};
const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const { play, setRate, stop } = await import("./voice.ts");
beforeEach(() => {
  stop();
  synth.prompt = true;
  synth.spoken.length = 0;
});

test("a line waits for the voices, then uses one that is English and lives on this device", async () => {
  const done = play("a", "x equals");
  arrive(online, french);
  assert.equal(synth.spoken.length, 0, "an online voice would send the worksheet away");
  arrive(online, french, english);
  assert.equal(synth.spoken.length, 1);
  assert.equal(synth.spoken[0].voice, english);
  synth.spoken[0].onend();
  assert.equal(await done, true);
});

test("a line that began in silence, because the voices were late, starts again with the first of them", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  synth.voices = [];
  const { play }: typeof import("./voice.ts") = await import(`./voice.ts?${"late"}`);
  const done = play("a", "x equals");
  t.mock.timers.tick(3500); // long enough to give up on them
  assert.equal(synth.spoken.length, 0);
  arrive(online, english);
  assert.deepEqual(synth.spoken.map(({ text }) => text), ["x equals"]);
  synth.spoken[0].onend();
  assert.equal(await done, true);
});

test("a new line stops the one before it, and never talks over it", async () => {
  const first = play("a", "one");
  const cancelled = synth.cancelled;
  const second = play("b", "two");
  assert.equal(await first, false);
  assert.ok(synth.cancelled > cancelled);
  await later(80);
  assert.deepEqual(synth.spoken.map(({ text }) => text), ["one", "two"]);
  synth.spoken[0].onend(); // the stopped line reports late
  synth.spoken[1].onend();
  assert.equal(await second, true);
});

test("a line is cut off when it has begun, not before, or Chrome says nothing any more", async () => {
  synth.prompt = false;
  const { cancelled } = synth;
  void play("a", "one");
  const done = play("b", "two");
  await later(150);
  assert.deepEqual([synth.cancelled, synth.spoken.length], [cancelled, 1], "the next line waits for that");
  synth.spoken[0].onstart();
  assert.equal(synth.cancelled, cancelled + 1);
  await later(150);
  synth.spoken[1].onstart();
  synth.spoken[1].onend();
  assert.equal(await done, true);
});

test("a voice that never begins does not keep the words back", async () => {
  synth.prompt = false;
  assert.equal(await play("a", "x or"), true);
});

test("Escape stops the line, also in the moment before it starts", async () => {
  void play("a", "one");
  const done = play("b", "two");
  page.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
  assert.equal(await done, false);
  await later(80);
  assert.deepEqual(synth.spoken.map(({ text }) => text), ["one"]);
});

test("a new speed starts with the next line and leaves this one alone", async () => {
  const done = play("a", "one");
  const cancelled = synth.cancelled;
  setRate(1.5);
  assert.equal(synth.cancelled, cancelled);
  synth.spoken[0].onend();
  await done;
  void play("b", "two");
  assert.deepEqual(synth.spoken.map(({ rate }) => rate), [1, 1.5]);
});

test("a line where nothing is said lasts a moment, then what follows it is read", async () => {
  const start = performance.now();
  assert.equal(await play("a", " "), true);
  assert.ok(performance.now() - start > 250);
  assert.equal(synth.spoken.length, 0);
});

test("a line still ends when the voice fails", async () => {
  const done = play("a", "x or");
  synth.spoken[0].onerror();
  assert.equal(await done, true);
});

test("without a voice of its own the page goes through the line in silence", async () => {
  synth.voices = [online];
  const { play }: typeof import("./voice.ts") = await import(`./voice.ts?${"alone"}`);
  assert.equal(await play("a", "x or"), true);
  assert.equal(synth.spoken.length, 0);
});
