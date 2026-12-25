// Lets the real NVDA read both pages in Chrome, one press of the down arrow after the other, and keeps every word of it in
// nvda.json.
// It runs on one of GitHub's Windows machines: see .github/workflows/nvda.yml.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { nvda } from '@guidepup/guidepup';
import { chromium } from 'playwright-core';
import { compare } from './compare.ts';
import { pages } from './pages.ts';

const browser = await chromium.launch({ channel: 'chrome', headless: false });
const chrome = browser.version();
const tab = await browser.newPage();
await nvda.start();
const said = {};
let version = '';
try {
  version = execFileSync(
    'powershell',
    ['-NoProfile', '-Command', '@(Get-Process nvda)[0].MainModule.FileVersionInfo.ProductVersion'],
    { encoding: 'utf8' },
  ).trim();
  for (const { name, html } of pages) {
    const file = join(tmpdir(), `${name}.html`);
    writeFileSync(file, html);
    await tab.goto(pathToFileURL(file).href);
    await tab.bringToFront();
    await wait(3000); // NVDA needs a moment to take in a new page
    await nvda.perform(nvda.keyboardCommands.exitFocusMode);
    await nvda.clearSpokenPhraseLog();
    await nvda.press('Control+Home', { capture: true });
    // At the end of a page the arrow only says the last line again.
    for (let last = '', again = 0; again < 3;) {
      await nvda.next({ capture: true });
      const now = await nvda.lastSpokenPhrase();
      again = now === last ? again + 1 : 0;
      last = now;
    }
    said[name] = await nvda.spokenPhraseLog();
    console.log(`${name}\n${said[name].join('\n')}\n`);
  }
} finally {
  await nvda.stop();
  await browser.close();
}

if (!/a\s+equals\s+b/.test(said[pages[0].name].join(' '))) {
  throw new Error(
    'NVDA did not say "a equals b" for the line "a = b". Either it was not reading this page, or its log keeps the signs as they are written. Then there is nothing to compare.',
  );
}
const { same, of } = compare(said);
writeFileSync(
  new URL('nvda.json', import.meta.url),
  `${JSON.stringify({ nvda: version, chrome, date: new Date().toISOString().slice(0, 10), first: { same, of }, said }, null, 2)}\n`,
);
console.log(`${same} of ${of} lines are the same, word for word.`);
