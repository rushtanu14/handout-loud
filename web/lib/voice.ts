import { useSyncExternalStore } from "react";

/*
 * The page's one voice. It uses voices that live on this device and no others: an online voice would send the
 * worksheet to a server. It reads one line at a time, and starting a line stops the one before it.
 */
const synth: SpeechSynthesis | undefined = globalThis.speechSynthesis;
const KNOWN = /samantha|daniel|karen|zira|david|mark|hazel|google/i; // macOS lists its joke voices first
const GUESS_MS_PER_LETTER = 65;
const FIRST_WORD_MS = 1500; // a voice that can say which word it is on has said the first by then, also in Safari, where it takes a second
const SILENCE_MS = 600; // a line where nothing is said still takes a moment, so it can be seen that nothing is said
const BREATH_MS = 60; // some browsers drop a line that is spoken in the same moment as a stop
const LATE_MS = 4000; // a voice that has not begun by then may never do so, and the words go on without it

let voice: SpeechSynthesisVoice | undefined;
let state: "waiting" | "ready" | "none" = synth ? "waiting" : "none";
let reading: { id: string; at: number } | undefined;
let finish: ((completed: boolean) => void) | undefined;
/** From when on the voice can take a line. Chrome falls silent for good when one is cut off before it has begun, so it is cut off as it begins. */
let freeAt = 0;

/** How fast lines are read. A new speed starts with the next line, so it never cuts off the one being read. */
export let rate = 1;
export const setRate = (next: number) => void (rate = next);

const watchers = new Set<() => void>();
const tell = () => watchers.forEach((watcher) => watcher());
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

export const useVoiceState = () => useSyncExternalStore(watch, () => state);
/** The character the voice has reached in this line, or -1 when it is not being read. */
export const useReadingAt = (id: string) => useSyncExternalStore(watch, () => (reading?.id === id ? reading.at : -1));

function findVoice() {
  const local = synth!.getVoices().filter((v) => v.localService);
  const english = local.filter((v) => /^en([-_]|$)/i.test(v.lang));
  voice = english.find((v) => v.default) ?? english.find((v) => KNOWN.test(v.name)) ?? english[0];
  if (voice) state = "ready";
  else if (local.length) state = "none"; // the online ones can be listed before those of this device
  tell();
}

if (synth) {
  synth.cancel(); // a line can outlive a refresh
  findVoice();
  synth.addEventListener?.("voiceschanged", findVoice);
  // Voices load late, and older versions of Safari never say so.
  let tries = 8;
  const retry = setInterval(() => {
    if (state === "waiting") findVoice();
    if (state === "waiting" && --tries > 0) return;
    clearInterval(retry);
    if (state === "waiting") state = "none";
    tell();
  }, 250);
}

function cut() {
  synth?.cancel();
  freeAt = performance.now() + BREATH_MS;
}

export function stop() {
  if (finish && performance.now() >= freeAt) cut();
  finish?.(false);
}

/** Reads one line. Resolves true when it reached the end, false when it was stopped. */
export function play(id: string, text: string): Promise<boolean> {
  stop();
  return new Promise((resolve) => {
    let timer = 0;
    let unwatch = () => {};
    const later = (ms: number, next: () => void) => {
      clearTimeout(timer);
      timer = window.setTimeout(next, ms);
    };
    const end = (completed: boolean) => {
      if (finish !== end) return;
      clearTimeout(timer);
      unwatch();
      finish = reading = undefined;
      tell();
      resolve(completed);
    };
    finish = end;
    const reach = (at: number) => {
      reading = { id, at };
      tell();
    };
    reach(0);

    // For a voice that never says which word it is on, and for no voice at all: move at a guessed pace.
    const words = [...text.matchAll(/\S+/g)];
    const walk = (i: number, silent: boolean) => {
      if (i === words.length) return silent && end(true);
      reach(words[i].index);
      later(((words[i][0].length + 2) * GUESS_MS_PER_LETTER) / rate, () => walk(i + 1, silent));
    };
    const speak = () => {
      if (!words.length) return later(SILENCE_MS / rate, () => end(true));
      if (!voice) return walk(0, true);
      const wait = freeAt - performance.now();
      if (wait > 0) return later(Math.min(wait, BREATH_MS), speak);
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = rate;
      utterance.onstart = () => {
        freeAt = 0;
        if (finish !== end) return cut();
        // Where a voice that says nothing would be by then.
        const next = words.findIndex(({ index }) => (index * GUESS_MS_PER_LETTER) / rate >= FIRST_WORD_MS);
        later(FIRST_WORD_MS, () => walk(next < 0 ? words.length : next, false));
      };
      utterance.onboundary = (event) => {
        if (finish !== end || event.name === "sentence") return;
        clearTimeout(timer);
        reach(event.charIndex);
      };
      utterance.onend = () => end(true);
      utterance.onerror = () => {
        if (finish !== end) return;
        freeAt = 0;
        walk(0, true);
      };
      freeAt = performance.now() + LATE_MS;
      later(LATE_MS, () => walk(0, true));
      synth!.speak(utterance);
    };
    if (state === "ready") return speak();
    // A line that is asked for before the voices are there waits for them. If it had to begin in silence, it starts again with the first of them.
    let known: string = state;
    unwatch = watch(() => {
      if (state === known) return;
      known = state;
      speak();
    });
    if (state === "none") speak();
  });
}

addEventListener("pagehide", stop);
addEventListener("keydown", (event) => {
  if (event.key === "Escape") stop();
});
