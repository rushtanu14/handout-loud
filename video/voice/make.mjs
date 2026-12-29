// Makes the voices for the film with eSpeak NG, the open source voice that also comes with the NVDA screen reader. One reads the
// worksheet. The other one, on a Mac only, says what stands on the screen, for film-spoken.mp4.
// It is only a tool for the film, so it is not installed with the app:  npm install --no-save espeak-ng && node
// video/voice/make.mjs
import ESpeakNg from "espeak-ng";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const file = new URL("lines.json", import.meta.url);
const lines = JSON.parse(readFileSync(file, "utf8"));

async function speak(text, voice = ["-v", "en-us", "-s", "152", "-p", "40"]) {
  const espeak = await ESpeakNg({
    arguments: ["-w", "o.wav", ...voice, "-g", "1", text],
    print() {},
    printErr() {},
  });
  const wav = Buffer.from(espeak.FS.readFile("o.wav"));
  const rate = wav.readUInt32LE(24);
  const samples = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length - ((wav.length - 44) % 2)));
  // Where the sound really stops, without the silence eSpeak leaves at the end.
  const last = samples.findLastIndex((s) => Math.abs(s) > 260);
  const first = samples.findIndex((s) => Math.abs(s) > 260);
  return { wav, rate, samples: samples.subarray(0, last), start: first / rate, end: last / rate };
}

for (const [name, line] of Object.entries(lines)) {
  const words = line.text.split(" ");
  const { wav, start, end } = await speak(line.text);
  writeFileSync(new URL(`${name}.wav`, import.meta.url), wav);
  // When each word begins: as long as everything before it takes to say.
  const marks = [start];
  for (let i = 1; i < words.length; i++) marks.push((await speak(words.slice(0, i).join(" "))).end);
  Object.assign(line, { seconds: Number(end.toFixed(2)), marks: marks.map((m) => Number(Math.min(m, end).toFixed(2))) });
}
writeFileSync(
  file,
  `{\n${Object.entries(lines)
    .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(",\n")}\n}\n`,
);
console.log(
  Object.entries(lines)
    .map(([k, { text, seconds }]) => `${seconds.toFixed(2)} s  ${k}: ${text}`)
    .join("\n"),
);

// spoken.json says when each line of the second voice begins. It must not talk over the first voice, whose times are in film.srt.
const seconds = (stamp) => stamp.split(/[:,]/).reduce((sum, part, i) => sum + part * [3600, 60, 1, 0.001][i], 0);
const taken = [...readFileSync(new URL("../film.srt", import.meta.url), "utf8").matchAll(/(\S+) --> (\S+)\n\[/g)].map(
  ([, from, to]) => [seconds(from), seconds(to)],
);
// If the picture shows a division or a web address, the voice says it too.
const env = new URL("../.env.local", import.meta.url);
const { VITE_DIVISION: division, VITE_ADDRESS: address } = existsSync(env) ? parseEnv(readFileSync(env, "utf8")) : {};
const script = JSON.parse(readFileSync(new URL("spoken.json", import.meta.url), "utf8"));
if (division) script[0][1] = script[0][1].replace(/\.$/, `, ${division.replace("&", "and")}.`);
if (address) script.splice(-2, 0, [167.8, `${address.replaceAll("-", " dash ").replaceAll(".", " dot ")}.`]);
let track = new Int16Array();
let head;
for (const [at, text] of script) {
  const { wav, rate, samples, end } = await speak(text, ["-v", "en-us+f3", "-s", "170", "-p", "50"]);
  const other = taken.find(([from, to]) => at < to && at + end > from);
  if (other) throw new Error(`From ${at} to ${(at + end).toFixed(2)}, but somebody speaks from ${other.join(" to ")}: ${text}`);
  taken.push([at, at + end]);
  const from = Math.round(at * rate);
  const longer = new Int16Array(from + samples.length);
  longer.set(track);
  longer.set(samples, from);
  track = longer;
  head = wav.subarray(0, 44);
}
head.writeUInt32LE(36 + track.byteLength, 4);
head.writeUInt32LE(track.byteLength, 40);
const whole = new URL("spoken.wav", import.meta.url).pathname;
writeFileSync(whole, Buffer.concat([head, Buffer.from(track.buffer)]));
execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "64000", whole, whole.replace(".wav", ".m4a")]);
