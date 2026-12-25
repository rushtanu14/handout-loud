// Makes the reading voice for the film with eSpeak NG, the open source voice that also comes with the NVDA screen reader.
// It is only a tool for the film, so it is not installed with the app:  npm install --no-save espeak-ng && node
// video/voice/make.mjs
import ESpeakNg from "espeak-ng";
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("lines.json", import.meta.url);
const lines = JSON.parse(readFileSync(file, "utf8"));

async function speak(text) {
  const espeak = await ESpeakNg({
    arguments: ["-w", "o.wav", "-v", "en-us", "-s", "152", "-p", "40", "-g", "1", text],
    print() {},
    printErr() {},
  });
  const wav = Buffer.from(espeak.FS.readFile("o.wav"));
  const rate = wav.readUInt32LE(24);
  const samples = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length - ((wav.length - 44) % 2)));
  // Where the sound really stops, without the silence eSpeak leaves at the end.
  const last = samples.findLastIndex((s) => Math.abs(s) > 260);
  const first = samples.findIndex((s) => Math.abs(s) > 260);
  return { wav, start: first / rate, end: last / rate };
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
