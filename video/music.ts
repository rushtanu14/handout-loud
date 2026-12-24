// The film's score and sounds, made from scratch in code, so there is nothing to license.
// The tune follows the question it is about: "x equals", a hole, "or x equals", a hole. The two missing notes only
// arrive at the end, when the question is answered.
import type { Clip, Cue } from "./kit.ts";
import { ANSWERS, FIXES, KEYS, PLAYS, RISES, SQUARES, SWITCH, TYPING } from "./scenes.ts";

const RATE = 48_000;
const BEAT = 0.75;
const BAR = 4 * BEAT;

const N = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 } as const;
/** "F#4" to hertz. */
const hz = (note: string) => 440 * 2 ** ((N[note.slice(0, -1) as keyof typeof N] + 12 * (Number(note.at(-1)) + 1) - 69) / 12);


// Bass note, then the notes above it, low to high.
const CHORDS: Record<string, string[]> = {
  Dm: ["D2", "A3", "D4", "F4", "A4"], Dm7: ["D2", "A3", "C4", "F4", "A4"], Bb: ["A#1", "F3", "A#3", "D4", "F4"], Bbmaj: ["A#1", "F3", "A3", "D4", "F4"],
  F: ["F1", "F3", "A3", "C4", "F4"], "F/A": ["A1", "F3", "A3", "C4", "F4"], C: ["C2", "E3", "G3", "C4", "E4"], Csus: ["C2", "F3", "G3", "C4", "F4"], "C/E": ["E2", "E3", "G3", "C4", "G4"],
  Am: ["A1", "E3", "A3", "C4", "E4"], Gm: ["G1", "D3", "G3", "A#3", "D4"],
};
/** One chord a bar. A scene starts on its own first chord. */
const SONG: Record<string, string[]> = {
  dark: ["", "", "", "Bbmaj", "C"],
  platform: ["Bbmaj", "F/A", "Csus"],
  rise: ["Dm", "Dm", "F/A", "Csus"],
  title: ["C"],
  open: ["F", "C/E", "Dm7", "Bb", "C"],
  fix: ["Bb", "C", "Dm7", "Am", "Bb", "C", "F", "C/E", "Dm7", "Am", "Bb", "Csus", "C", "F"],
  after: ["Bbmaj", "Csus", "C"],
  student: ["Bb", "F/A", "F", "C/E", "Bb", "C"],
  built: ["Bbmaj", "F/A", "Gm", "Bb", "C", "Gm", "C"],
  close: ["", "", "", "Bb", "F", "F"],
};
/** The tune: beat, note, how long. */
const TUNE = [[0, "C5", 0.5], [0.5, "D5", 0.5], [1, "F5", 2], [4, "G5", 0.5], [4.5, "D5", 0.5], [5, "E5", 2.6]] as const;
const MISSING = [[2, "A5", 2], [6, "F5", 3]] as const;

/** Writes the whole score. `starts` holds the second each scene begins, `cues` everything the reading voice says. */
export async function score(length: number, starts: Record<string, number>, cues: Cue[], narrator: ArrayBuffer | null): Promise<AudioBuffer> {
  const audio = new OfflineAudioContext(2, Math.ceil(length * RATE), RATE);
  let seed = 7;
  const chance = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };


  // ---- The desk ----
  const gain = (value: number, to?: AudioNode) => {
    const node = new GainNode(audio, { gain: value });
    if (to) node.connect(to);
    return node;
  };
  const out = new DynamicsCompressorNode(audio, { threshold: -16, ratio: 2.5, attack: 0.02, release: 0.3, knee: 12 });
  out.connect(audio.destination);
  const music = gain(1, out);

  const noise = audio.createBuffer(1, RATE * 4, RATE);
  noise.getChannelData(0).forEach((_, i, all) => { all[i] = chance() * 2 - 1; });
  const hall = audio.createBuffer(2, RATE * 3.2, RATE);
  for (const side of [0, 1]) {
    const data = hall.getChannelData(side);
    let soft = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / RATE;
      // Later echoes are duller, as in a real room.
      soft += (chance() * 2 - 1 - soft) * Math.max(0.05, 0.55 * Math.exp(-t * 1.6));
      data[i] = soft * Math.exp(-t * 2.1) * Math.min(1, t / 0.012);
    }
  }
  const room = new ConvolverNode(audio, { buffer: hall });
  room.connect(gain(0.5, music));
  const place = (dry: number, wet: number, pan = 0) => {
    const node = new StereoPannerNode(audio, { pan });
    node.connect(gain(dry, music));
    node.connect(gain(wet, room));
    return node;
  };

  // ---- The instruments ----
  const hum = (type: OscillatorType, frequency: number, from: number, to: number, into: AudioNode, detune = 0) => {
    const osc = new OscillatorNode(audio, { type, frequency, detune });
    osc.connect(into);
    osc.start(from);
    osc.stop(to);
    return osc;
  };
  const hiss = (from: number, seconds: number, into: AudioNode) => {
    const source = new AudioBufferSourceNode(audio, { buffer: noise, loop: true });
    source.connect(into);
    source.start(from, chance() * 3, seconds);
  };

  const pianoLow = place(0.85, 0.5, -0.12);
  const pianoHigh = place(0.85, 0.6, 0.14);
  /** A felt piano: a few partials that each fade at their own pace, two strings a hair apart, and the soft knock of the hammer. */
  const piano = (at: number, note: string, seconds: number, force: number) => {
    const f = hz(note);
    const from = Math.max(0, at + (chance() - 0.5) * 0.016);
    const into = f < 260 ? pianoLow : pianoHigh;
    const hold = 2.6 * (220 / f) ** 0.4;
    for (let n = 1; n <= 7; n++) {
      const pitch = f * n * Math.sqrt(1 + 0.0004 * n * n);
      if (pitch > 9000) break;
      const loud = 0.17 * force * [1, 0.5, 0.26, 0.13, 0.07, 0.04, 0.025][n - 1] * force ** (n * 0.18);
      const tau = hold / (1 + 0.6 * (n - 1));
      const end = Math.min(length, from + Math.min(seconds + 1.4, tau * 5));
      if (end <= from) continue;
      const env = gain(0, into);
      env.gain.setValueAtTime(0, from);
      env.gain.linearRampToValueAtTime(loud, from + 0.007);
      env.gain.setTargetAtTime(0, from + 0.007, tau * 0.55);
      env.gain.setTargetAtTime(0, Math.min(end - 0.05, from + seconds), 0.28);
      hum("sine", pitch, from, end, env, n < 3 ? -0.8 : 0);
      if (n < 3) hum("sine", pitch, from, end, env, 1);
    }
    const knock = new BiquadFilterNode(audio, { type: "bandpass", frequency: 260 + f * 0.6, Q: 0.8 });
    const tap = gain(0, knock);
    knock.connect(into);
    tap.gain.setValueAtTime(0.05 * force, from);
    tap.gain.exponentialRampToValueAtTime(0.0001, from + 0.05);
    hiss(from, 0.06, tap);
  };

  const warmth = new BiquadFilterNode(audio, { type: "lowpass", frequency: 500, Q: 0.3 });
  warmth.connect(place(0.75, 0.55));
  const pad = (bar: number, notes: string[], loud: number) => {
    const from = bar * BAR;
    const end = Math.min(length, from + BAR + 1.6);
    for (const note of notes) {
      const env = gain(0, warmth);
      env.gain.setValueAtTime(0, from);
      env.gain.linearRampToValueAtTime(0.03 * loud, from + 1.1);
      env.gain.setValueAtTime(0.03 * loud, from + BAR - 0.3);
      env.gain.linearRampToValueAtTime(0, end);
      for (const detune of [-7, 0, 6]) hum("sawtooth", hz(note), from, end, env, detune);
    }
  };

  const pluckLeft = place(0.6, 0.35, -0.35);
  const pluckRight = place(0.6, 0.35, 0.35);
  const pluck = (at: number, note: string, loud: number, right: boolean) => {
    const f = hz(note);
    for (const [times, level, fade] of [[1, 1, 0.34], [3.98, 0.22, 0.09], [2, 0.16, 0.2]]) {
      const env = gain(0, right ? pluckRight : pluckLeft);
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(0.14 * loud * level, at + 0.003);
      env.gain.setTargetAtTime(0, at + 0.003, fade * 0.55);
      hum("sine", f * times, at, Math.min(length, at + fade * 5), env);
    }
  };

  const low = place(1, 0.03);
  const bass = (at: number, note: string, seconds: number, loud: number) => {
    const env = gain(0, low);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.2 * loud, at + 0.03);
    env.gain.setTargetAtTime(0.12 * loud, at + 0.03, 0.4);
    env.gain.setTargetAtTime(0, at + seconds - 0.08, 0.09);
    hum("sine", hz(note), at, Math.min(length, at + seconds + 0.6), env);
    hum("triangle", hz(note) * 2, at, Math.min(length, at + seconds + 0.6), gain(0.16, env));
  };

  const drums = place(1, 0.1);
  const kick = (at: number, loud: number) => {
    const env = gain(0, drums);
    env.gain.setValueAtTime(0.34 * loud, at);
    env.gain.setTargetAtTime(0, at + 0.03, 0.085);
    const osc = hum("sine", 105, at, at + 0.6, env);
    osc.frequency.setValueAtTime(105, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.09);
  };
  const brush = (at: number, loud: number, frequency: number, fade: number, pan: number) => {
    const band = new BiquadFilterNode(audio, { type: "bandpass", frequency, Q: 0.9 });
    band.connect(place(1, 0.16, pan));
    const env = gain(0, band);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(loud, at + 0.006);
    env.gain.setTargetAtTime(0, at + 0.006, fade);
    hiss(at, fade * 7, env);
  };


  // ---- Who plays when ----
  const up = (note: string, octaves = 1) => note.replace(/\d/, (n) => String(Number(n) + octaves));
  const tune = (at: number, force: number, notes: readonly (readonly [number, string, number])[] = TUNE) => {
    for (const [beat, note, beats] of notes) piano(at + beat * BEAT, note, beats * BEAT, force * (beats > 1 ? 1 : 0.8));
  };
  const roll = (at: number, chord: string, force: number, beats = 4) => {
    const [root, ...notes] = CHORDS[chord];
    [up(root), ...notes].forEach((note, i) => piano(at + i * 0.045, note, beats * BEAT, force * (i ? 0.62 : 0.8)));
  };
  const under = (at: number, chord: string, force: number) => {
    const [root, a, b, c] = CHORDS[chord];
    [up(root), a, b, c].forEach((note, i) => piano(at + i * BEAT, note, (4 - i) * BEAT, force * (i ? 0.5 : 0.7)));
  };
  const loudness: Record<string, number> = { dark: 0.6, platform: 0.9, rise: 0.7, title: 1.5, open: 0.6, fix: 0.7, after: 0.6, student: 0.55, built: 0.6, close: 1 };
  for (const [scene, start] of Object.entries(starts)) {
    SONG[scene].forEach((name, bar) => {
      if (!name) return;
      const at = start + bar * BAR;
      const [root, ...notes] = CHORDS[name];
      pad(at / BAR, notes, loudness[scene] * (scene === "rise" && bar > 1 ? 1.7 : 1));
      const working = scene === "open" || scene === "fix";
      if (working || scene === "built" || (scene === "student" && bar > 3)) {
        const order = [up(root, root < "D" ? 1 : 2), notes[1], notes[3], notes[2], up(notes[3]), notes[2], notes[3], notes[1]];
        order.forEach((note, i) => pluck(at + (i * BAR) / 8, note, (i % 4 === 0 ? 0.8 : 0.5) * (scene === "fix" ? 1 : 0.75), i % 2 === 1));
      }
      if (working) {
        bass(at, root, BEAT * 1.5, 0.9);
        bass(at + BEAT * 1.5, root, BEAT, 0.65);
        bass(at + BEAT * 2.5, root, BEAT * 1.5, 0.8);
      } else bass(at, root, BAR, scene === "title" ? 1.1 : 0.6);
      if (scene === "fix") {
        kick(at, 0.85);
        kick(at + BEAT * 2.5, 0.6);
        for (const beat of [1, 3]) brush(at + beat * BEAT, 0.055, 1700, 0.05, 0.05);
        for (let i = 0; i < 8; i++) brush(at + (i * BEAT) / 2, i % 2 ? 0.028 : 0.015, 7600, 0.022, 0.25);
      }
    });
  }
  warmth.frequency.setValueAtTime(420, 0);
  for (const [scene, frequency] of [["platform", 700], ["rise", 620], ["title", 1500], ["open", 1000], ["fix", 1250], ["after", 800], ["student", 900], ["built", 900], ["close", 1500]] as const) {
    if (starts[scene] !== undefined) warmth.frequency.setTargetAtTime(frequency, starts[scene], 0.5);
  }

  // ---- Sounds, scene by scene ----
  const effects = gain(0.9, out);
  const swish = (at: number, seconds: number, loud: number, from: number, to: number, q = 0.8) => {
    const band = new BiquadFilterNode(audio, { type: "bandpass", frequency: from, Q: q });
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + seconds);
    band.connect(effects);
    const env = gain(0, band);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(loud, at + seconds * 0.45);
    env.gain.linearRampToValueAtTime(0, at + seconds);
    hiss(at, seconds, env);
    return env;
  };
  const click = (at: number, loud = 1) => {
    for (const [t, f, level] of [[0, 2100, 0.07], [0.075, 1500, 0.04]]) {
      const env = gain(0, effects);
      env.gain.setValueAtTime(level * loud, at + t);
      env.gain.setTargetAtTime(0, at + t, 0.007);
      hum("triangle", f, at + t, at + t + 0.06, env);
    }
  };
  const chime = (at: number, notes: string[], gap: number, loud: number) => notes.forEach((note, i) => pluck(at + i * gap, note, loud, i % 2 === 1));

  /** A slab coming to rest in the paper: a knock with some weight. */
  const thud = (at: number, loud: number) => {
    const env = gain(0, effects);
    env.gain.setValueAtTime(0.3 * loud, at);
    env.gain.setTargetAtTime(0, at + 0.01, 0.055);
    const osc = hum("sine", 150, at, at + 0.4, env);
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(62, at + 0.07);
    swish(at - 0.06, 0.12, 0.09 * loud, 500, 1500);
    env.connect(gain(0.25, room));
  };
  const switched = (at: number) => {
    click(at, 2.2);
    for (const later of [0.07, 0.2]) click(at + later, 0.9);
    const buzz = gain(0, effects);
    buzz.gain.setValueAtTime(0, at);
    buzz.gain.linearRampToValueAtTime(0.012, at + 0.3);
    buzz.gain.setTargetAtTime(0.003, at + 0.6, 1);
    hum("sawtooth", 120, at, Math.min(length, at + 6), buzz);
  };
  const keyPress = (at: number, loud = 1) => {
    click(at, 1.5 * loud);
    swish(at, 0.05, 0.12 * loud, 1800, 900);
  };
  const sounds: Record<string, (at: number) => void> = {
    dark(at) {
      piano(at + 4.6, "D3", 2.4, 0.55);
      piano(at + 6.9, "A2", 2, 0.5);
      switched(at + 8.9);
      tune(at + 8.25, 0.62);
    },
    platform(at) {
      // The train: a rumble that swells, passes and falls in pitch.
      const by = at + 5.55;
      const rumble = new BiquadFilterNode(audio, { type: "lowpass", frequency: 160, Q: 0.6 });
      rumble.connect(effects);
      rumble.connect(gain(0.3, room));
      rumble.frequency.setValueAtTime(90, at);
      rumble.frequency.linearRampToValueAtTime(420, by);
      rumble.frequency.linearRampToValueAtTime(110, by + 2.25);
      const env = gain(0, rumble);
      env.gain.setValueAtTime(0, at);
      env.gain.linearRampToValueAtTime(0.16, at + 2.25);
      env.gain.exponentialRampToValueAtTime(0.75, by);
      env.gain.exponentialRampToValueAtTime(0.05, by + 2.4);
      env.gain.linearRampToValueAtTime(0, at + 9.3);
      hiss(at, 9.3, env);
      for (let i = 0; i < 9; i++) for (const twice of [0, 0.09]) thud(by - 1.4 + i * 0.35 + twice, 0.2 * Math.exp(-(((i - 4) / 2.6) ** 2)));
      under(at, "Bbmaj", 0.5);
      under(at + BAR, "F/A", 0.5);
      for (const [bar, note] of [[0, "D5"], [1, "C5"], [2, "G4"]] as const) piano(at + bar * BAR, note, BAR, 0.55);
    },
    rise(at) {
      for (const [begins, [, , count]] of RISES) {
        const pace = count > 4 ? 4 : 2;
        for (let i = 0; i < count; i++) thud(at + begins + (i * 0.6 + 1.05) / pace, count > 4 ? 0.45 : 1);
      }
      swish(at + 5.6, 2.2, 0.05, 260, 1300);
      tune(at + 5.25, 0.72);
      roll(at + 2 * BAR, "F/A", 0.6);
      roll(at + 3 * BAR, "Csus", 0.6);
    },
    title(at) {
      for (let i = 0; i < 5; i++) thud(at + 0.2 + i * 0.09, 0.35);
      roll(at, "C", 0.95);
      piano(at + 0.2, "G5", 2, 0.65);
    },
    open(at) {
      swish(at + 2.35, 0.3, 0.09, 1400, 500);
      thud(at + 2.55, 0.5);
      click(at + 4.28);
      click(at + 12.93);
    },
    fix(at) {
      click(at + 1.28);
      // Every fix is one step up the scale, and the last one is home.
      FIXES.forEach(([from, over], n) => {
        const [t, i] = [from + over + 0.08, n / 2];
        click(at + t, n % 2 ? 0.7 : 1);
        if (n % 2) return;
        const note = ["F4", "G4", "A4", "C5", "D5", "F5"][i];
        chime(at + t + 0.12, i === 5 ? [note, "A5", "C6"] : [note, up(note)], 0.09, 0.85);
      });
      for (const play of PLAYS) click(at + play + 0.78, 0.8);
      for (const [from, seconds] of Object.values(TYPING)) for (let i = 0; i < seconds * 8; i++) keyPress(at + from + i / 8, 0.14);
      roll(at + 13 * BAR, "F", 0.8, 6);
    },
    after(at) {
      click(at + SWITCH);
      chime(at + SWITCH + 0.15, ["F5", "A5", "C6"], 0.09, 0.85);
    },
    student(at) {
      for (const tab of KEYS.tab) keyPress(at + tab, 0.55);
      for (const typed of KEYS.typed) keyPress(at + typed, 0.4);
      click(at + 1.88);
      under(at + 4 * BAR, "Bb", 0.45);
      under(at + 5 * BAR, "C", 0.45);
    },
    built(at) { for (let i = 0; i < 59; i++) click(at + SQUARES + i * 0.022, 0.2); },
    close(at) {
      const lit = at + ANSWERS.lamp;
      piano(at + ANSWERS.two + 0.05, "A4", 2, 0.5);
      piano(at + ANSWERS.three + 0.05, "F4", 2, 0.5);
      switched(lit);
      // The tune again, and this time nothing is missing.
      tune(lit + 0.35, 0.8);
      tune(lit + 0.35, 0.95, MISSING);
      roll(at + 4 * BAR + 2.3, "F", 1, 8);
      piano(at + 5 * BAR + 0.6, "A5", 3, 0.42);
      piano(at + 4 * BAR + 1.7, "C6", 3, 0.32);
    },
  };
  for (const [name, at] of Object.entries(starts)) sounds[name](at);

  // ---- The reading voice ----
  const speaker = new BiquadFilterNode(audio, { type: "highpass", frequency: 130 });
  const softer = new BiquadFilterNode(audio, { type: "peaking", frequency: 3200, gain: -4, Q: 0.8 });
  speaker.connect(softer).connect(gain(1.15, out));
  softer.connect(gain(0.16, room));
  const clips = new Map<Clip, AudioBuffer>();
  for (const { clip } of cues) if (!clips.has(clip)) clips.set(clip, await audio.decodeAudioData(await (await fetch(`/voices/${clip}.wav`)).arrayBuffer()));
  for (const { clip, at, from = 0, to = 99 } of cues) {
    const seconds = Math.min(to, clips.get(clip)!.duration) - from;
    const env = gain(0, speaker);
    env.gain.setValueAtTime(1, at);
    env.gain.setValueAtTime(1, at + seconds - 0.02);
    env.gain.linearRampToValueAtTime(0, at + seconds + 0.01);
    const source = new AudioBufferSourceNode(audio, { buffer: clips.get(clip) });
    source.connect(env);
    source.start(at, from, seconds + 0.02);
    // The music makes room for it.
    music.gain.setTargetAtTime(0.5, at - 0.1, 0.06);
    music.gain.setTargetAtTime(1, at + seconds + 0.15, 0.25);
  }

  if (narrator) await narrate(audio, narrator, music, out);
  return level(await audio.startRendering(), -16);
}

/** Puts a recorded voice on top, and turns the music down while it speaks. */
async function narrate(audio: OfflineAudioContext, voice: ArrayBuffer, music: GainNode, out: AudioNode) {
  const buffer = await audio.decodeAudioData(voice);
  const source = new AudioBufferSourceNode(audio, { buffer });
  const loud = new GainNode(audio, { gain: 1 });
  source.connect(loud).connect(out);
  source.start(0);
  const data = buffer.getChannelData(0);
  const size = Math.round(buffer.sampleRate * 0.05);
  const power = Array.from({ length: Math.floor(data.length / size) }, (_, w) => Math.sqrt(data.subarray(w * size, (w + 1) * size).reduce((sum, x) => sum + x * x, 0) / size));
  const top = Math.max(...power, 1e-6);
  loud.gain.value = 0.32 / top;
  let quietFor = 99;
  power.forEach((p, w) => {
    quietFor = p > top * 0.12 ? 0 : quietFor + 1;
    music.gain.setTargetAtTime(quietFor < 9 ? 0.42 : 1, w * 0.05, quietFor < 9 ? 0.06 : 0.25);
  });
}

/** Sets how loud the whole film is (LUFS, as video sites measure it), without letting peaks clip. */
async function level(buffer: AudioBuffer, target: number): Promise<AudioBuffer> {
  // What an ear hears: a little more of the highs, much less of the rumble.
  const ear = new OfflineAudioContext(2, buffer.length, buffer.sampleRate);
  const shelf = new BiquadFilterNode(ear, { type: "highshelf", frequency: 1680, gain: 4 });
  shelf.connect(new BiquadFilterNode(ear, { type: "highpass", frequency: 38, Q: -6 /* decibels, so half */ })).connect(ear.destination);
  const source = new AudioBufferSourceNode(ear, { buffer });
  source.connect(shelf);
  source.start();
  const heard = await ear.startRendering();
  const size = Math.round(buffer.sampleRate * 0.4);
  const blocks: number[] = [];
  for (let from = 0; from + size <= buffer.length; from += size / 4) {
    blocks.push([0, 1].reduce((sum, side) => sum + heard.getChannelData(side).subarray(from, from + size).reduce((a, x) => a + x * x, 0) / size, 0));
  }
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  const loudness = (power: number) => -0.691 + 10 * Math.log10(Math.max(power, 1e-12));
  const audible = blocks.filter((b) => loudness(b) > -70);
  const now = loudness(mean(audible.filter((b) => loudness(b) > loudness(mean(audible)) - 10)));

  const amount = 10 ** ((target - now) / 20);
  const ceiling = 10 ** (-1.2 / 20);
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side);
    for (let i = 0; i < data.length; i++) {
      const x = data[i] * amount;
      // Above 70% the peaks bend instead of clipping.
      const size = Math.abs(x);
      data[i] = size <= 0.7 ? x : Math.sign(x) * (0.7 + (ceiling - 0.7) * Math.tanh((size - 0.7) / (ceiling - 0.7)));
    }
  }
  return buffer;
}
