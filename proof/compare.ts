// Compares what the real NVDA said with what this tool says. "node proof/compare.ts" counts the lines that are the same, word for
// word, and prints the others.
// nvda.json comes from .github/workflows/nvda.yml and is never written by hand. The first count stays in it, because after a
// repair the same lines prove less.
import { existsSync, readFileSync } from 'node:fs';
import { pages } from './pages.ts';

interface Proof {
  nvda: string;
  chrome: string;
  date: string;
  first: { same: number; of: number };
  /** Everything NVDA said, by the name of the page. */
  said: Record<string, string[]>;
}
const file = new URL('nvda.json', import.meta.url);
export const proof: Proof | undefined = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;

/** Commas and quotation marks are a pause or nothing at all, so they do not count. */
const clean = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[,"“”‘’'\s]+/g, ' ')
    .replace(/ (?=[.;:?!)])|(?<=\() /g, '')
    .trim()} `;

/**
 * Looks for our lines in what NVDA said, from the top of each page to its end. What it said beside them, such as "main landmark",
 * does not matter.
 */
export function compare(said: Proof['said']) {
  const others: { ours: string[]; nvda: string }[] = [];
  let [same, of] = [0, 0];
  for (const { name, lines } of pages) {
    const all = clean((said[name] ?? []).join(' '));
    let at = 0;
    let missing: string[] = [];
    const upTo = (next: number) => {
      if (missing.length) others.push({ ours: missing, nvda: all.slice(at, next).trim() });
      missing = [];
    };
    for (const line of lines) {
      const words = clean(line);
      const found = all.indexOf(words, at);
      of++;
      if (found < 0) {
        missing.push(line);
        continue;
      }
      same++;
      upTo(found);
      at = found + words.length - 1;
    }
    upTo(all.length);
  }
  return { same, of, others };
}

if (import.meta.main) {
  if (!proof) {
    console.log('NVDA has not read these pages yet. How to let it: see "How close is it to a screen reader?" in README.md.');
  } else {
    const { same, of, others } = compare(proof.said);
    for (const { ours, nvda } of others) console.log(`\nHandout Loud: ${ours.join('\n              ')}\nNVDA:         ${nvda}`);
    console.log(`\nNVDA ${proof.nvda} in Chrome ${proof.chrome}, ${proof.date}, without tables and lines with faults`);
    console.log(
      `The first time ${proof.first.same} of ${proof.first.of} lines were the same, word for word. Now it is ${same} of ${of}.`,
    );
  }
}
