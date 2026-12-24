// The student page in the installed Chrome, opened from disk. Skips if Chrome is missing.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';
import { type Browser, chromium, type Page } from 'playwright-core';
import { build, type Rollup } from 'vite';
import { applyFix } from './fix.ts';
import { review, say, startSpeech } from './listen.ts';
import { toPage } from './page.ts';
import { readDocx } from './read-docx.ts';
import { M, makeDocx, p, run } from './sample.ts';

const folder = mkdtempSync(join(tmpdir(), 'handout-'));
let browser: Browser;
let skip = '';
before(async () => {
  await startSpeech();
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  } catch (error) {
    skip = `Chrome did not start: ${(error as Error).message.split('\n')[0]}`;
  }
});
after(async () => {
  await browser?.close();
  rmSync(folder, { recursive: true, force: true });
});

const read = (body?: string) => readDocx(makeDocx(body), DOMParser);
const save = (name: string, html: string) => {
  writeFileSync(join(folder, name), html);
  return pathToFileURL(join(folder, name)).href;
};
const values = (page: Page) => page.$$eval('input, textarea', (boxes) => boxes.map((b) => (b as HTMLInputElement).value));
const download = async (page: Page, as: string) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save my answers' }).click()]);
  await file.saveAs(join(folder, as));
  return { name: file.suggestedFilename(), url: pathToFileURL(join(folder, as)).href };
};
const cell = (t: string) => `<w:tc>${p(t && run(t))}</w:tc>`;
const BODY = [
  p(run('Living things')), p(run('1. Explain why cells divide.')), p(run('Part B', '<w:b/>')), p(run('Speed: ____ m/s')), p(M.math(M.r('x='), M.frac(M.r('___'), M.r('2')), M.r('+'), M.r('___'))),
  `<w:tbl><w:tr>${cell('Metal')}${cell('Symbol')}</w:tr><w:tr>${cell('Iron')}${cell('')}</w:tr></w:tbl>`,
].join('');

test('the policy allows exactly the one script and the one style sheet in the page', () => {
  const html = toPage(read(), 'Sample.docx');
  const hash = (tag: string) => createHash('sha256').update(new RegExp(`<${tag}>([^]*?)</${tag}>`).exec(html)![1]).digest('base64');
  assert.ok(html.includes(`content="default-src 'none'; img-src data:; style-src 'sha256-${hash('style')}'; script-src 'sha256-${hash('script')}'; base-uri 'none'; form-action 'none'"`));
  assert.equal(html.match(/<script/g)?.length, 1);
  assert.ok(!/ (?:style|on\w+)=/.test(html));
});

test('answers survive a refresh, are saved into a file, and that file opens with them, still editable', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext();
  const page = await context.newPage();
  const asked: string[] = [];
  const errors: string[] = [];
  context.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) asked.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(save('sheet.html', toPage(read(BODY), 'Cells.docx')));
  const names = ['Name', 'Answer to 1. Explain why cells divide.', 'Blank 1, after Speed', 'Equation blank 1, in x equals blank 1 over 2 plus blank 2', 'Equation blank 2, in x equals blank 1 over 2 plus blank 2', 'Answer for table 1, row 2, Iron, Symbol'];
  const typed = ['Ana Díaz', 'To grow.\nSecond "line" <b>&amp;', '</textarea><script>document.title="hacked"</script>', '"><img src=x>', '4', 'Fe'];
  for (const [i, name] of names.entries()) await page.getByRole('textbox', { name, exact: true }).fill(typed[i]);
  await page.reload();
  assert.deepEqual(await values(page), typed);

  await page.setViewportSize({ width: 1280, height: 420 });
  const file = await download(page, 'done.html');
  assert.match(file.name, /^Cells Ana Díaz \d\d-\d\d-\d\d\.html$/); // the time, so a second save is a file of its own and not "(1)"
  assert.ok((await page.getByRole('status').innerText()).includes(`in a file called ${file.name}.`));
  assert.deepEqual(await values(page), typed);
  assert.ok(await page.locator('#status').evaluate((said) => said.getBoundingClientRect().bottom <= innerHeight), 'where the file is can be read without scrolling');

  // On another computer: nothing kept in the browser, only the file.
  const other = await browser.newContext({ offline: true });
  const again = await other.newPage();
  await again.goto(file.url);
  assert.deepEqual(await values(again), typed);
  assert.equal(await again.title(), 'Cells');
  await again.getByLabel('Blank 1, after Speed').fill('7');
  const second = await download(again, 'done2.html');
  const last = await other.newPage();
  await last.goto(second.url);
  assert.deepEqual(await values(last), typed.with(2, '7'));

  // The file has the answers now, so the next person at this computer finds nothing, and neither does a page that looks for them.
  const kept = () => page.evaluate(() => Object.keys(localStorage).length);
  const blank = typed.map(() => '');
  assert.equal(await kept(), 0);
  await page.reload();
  assert.deepEqual(await values(page), blank);
  await page.goto(file.url); // as the teacher opens what was handed in
  assert.deepEqual([await values(page), await kept()], [typed, 0]);

  // What is changed and not saved is kept, for that one page only.
  const sheet = pathToFileURL(join(folder, 'sheet.html')).href;
  await page.getByLabel('Name', { exact: true }).fill('Someone else');
  await page.goto(sheet);
  assert.deepEqual(await values(page), blank);
  await page.getByLabel('Name', { exact: true }).fill('Bo');
  await page.goto(save('other.html', toPage(read(BODY.replace('divide', 'die')), 'Cells.docx')));
  assert.deepEqual(await values(page), blank);
  await page.goto(file.url);
  assert.deepEqual(await values(page), typed.with(0, 'Someone else'));

  page.once('dialog', (d) => d.accept());
  await page.goto(sheet);
  assert.deepEqual(await values(page), blank.with(0, 'Bo'));
  await page.getByRole('button', { name: 'Clear my answers' }).click();
  await page.getByText('All answers are cleared.').waitFor();
  await page.reload();
  assert.deepEqual(await values(page), typed.map(() => ''));
  assert.deepEqual([asked, errors], [[], []]);
  await context.close();
  await other.close();
});

test('with storage switched off the page says so, and saving still works', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext();
  await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('no'); } }));
  const page = await context.newPage();
  await page.goto(save('nostore.html', toPage(read(BODY), 'Cells.docx')));
  assert.match(await page.locator('#note').innerText(), /cannot keep your answers/);
  await page.getByLabel('Name', { exact: true }).fill('Bo');
  await page.goto((await download(page, 'bo.html')).url);
  assert.equal((await values(page))[0], 'Bo');
  await context.close();
});

test('with scripts switched off the page never offers a button that does nothing', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(save('noscript.html', toPage(read(BODY), 'Cells.docx')));
  assert.equal(await page.getByRole('button').count(), 0);
  assert.match(await page.locator('#note').innerText(), /cannot be saved in this view/);
  await context.close();
});

const fixedSample = () => {
  let w = applyFix(read(), [7], { kind: 'heading', level: 2 });
  w = applyFix(w, [8], { kind: 'describe', part: 0, text: 'Figure 1. Distance against time.' });
  w = applyFix(w, [12], { kind: 'equation', part: 0, mathml: '<mi>v</mi><mo>=</mo><mfrac><mi>d</mi><mi>t</mi></mfrac>' });
  return applyFix(w, [14], { kind: 'header-row' });
};

const SUM = M.math(M.r('y='), ...['a', 'b', 'c', 'd', 'e', 'f'].flatMap((l) => [M.r('+'), M.frac(M.r(`${l}+1`), M.r(`${l}-1`))]));
const LONG = [
  p(run('1. What was the coldest day?')), p(run('2. Simplify ') + SUM + run(' if you can.')), p(SUM), p(run('Speed: ____ m/s, ') + run('coloured', '<w:color w:val="FFC000"/>') + run(' and marked', '<w:highlight w:val="yellow"/>')),
  `<w:tbl>${['Day', 'Mon', 'Tue'].map((day, r) => `<w:tr>${[day, 'Rain', 'Wind', 'Sun', 'Cloud', 'High', 'Low', 'Notes'].map((t, c) => cell(r && c ? '' : t)).join('')}</w:tr>`).join('')}</w:tbl>`,
].join('');

test('a long answer shows in full on the screen and on paper, also in a table with many columns', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  await page.goto(save('long.html', toPage(read(LONG), 'Long.docx')));
  for (const box of await page.locator('textarea').all()) await box.fill('It was Monday, because the graph shows that the line is lowest there and rises for the rest of the week.');
  await page.getByLabel('Blank 1, after Speed').fill('about twelve and a half');
  const cut = () => page.evaluate(() => [
    ...[...document.querySelectorAll('input, textarea')].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.getAttribute('aria-label')),
    ...[...document.querySelectorAll('.wide-table, .equation')].filter((b) => getComputedStyle(b).overflowX === 'visible' && b.scrollWidth > b.clientWidth + 1).map((b) => b.className),
    ...(document.documentElement.scrollWidth > innerWidth ? ['page'] : []),
  ]);
  for (const width of [1280, 800, 375]) {
    await page.setViewportSize({ width, height: 800 });
    assert.deepEqual(await cut(), [], `${width} pixels`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.ok(await page.locator('.wide-table').evaluate((div) => div.scrollWidth <= div.clientWidth), 'the table uses the room beside the column');
  const long = 'about twelve and a half, because '.repeat(6);
  await page.getByLabel('Blank 1, after Speed').fill(long);
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  for (const width of [718, 640]) { // A4 and Letter between their margins
    await page.setViewportSize({ width, height: 900 });
    assert.deepEqual(await cut(), [], `paper ${width}`);
  }
  const written = (await values(page)).filter(Boolean);
  assert.ok(written.includes(long));
  assert.deepEqual(await page.locator('ins').allTextContents(), written);
  assert.equal(await page.locator(':is(input, textarea):has(+ ins)').filter({ visible: true }).count(), 0);
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  assert.equal(await page.locator('ins').count(), 0);

  // Real printing asks for the words while the page still has the shape of the screen.
  await page.emulateMedia({ media: null });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => addEventListener('beforeprint', () => { document.title = JSON.stringify([...document.querySelectorAll('ins')].map((words) => words.textContent)); }));
  await page.evaluate(() => { Object.assign(window, { print: () => { document.body.dataset.asked = 'yes'; } }); });
  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  assert.equal(await page.evaluate(() => document.body.dataset.asked), 'yes');
  await page.pdf();
  assert.deepEqual(JSON.parse(await page.title()), written);
  await page.close();
});

test('on a phone a label and its box share a line, and a long answer still fits', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
  await page.goto(save('phone.html', toPage(fixedSample(), 'Sample.docx')));
  for (const name of ['Blank 2, after Date', 'Blank 4, after or x =']) {
    const box = page.getByLabel(name, { exact: true });
    assert.ok((await box.evaluate((el) => el.parentElement!.offsetHeight)) < 60, name);
    assert.equal(await box.evaluate((el) => el.parentElement!.textContent), name.endsWith('=') ? 'x = ' : 'Date: ');
    await box.fill('a long answer '.repeat(8));
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  await page.close();
});

test('where the style sheet cannot grow a box, the script does', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  await page.addInitScript(() => { CSS.supports = () => false; });
  await page.goto(save('rows.html', toPage(read(LONG), 'Long.docx').replaceAll('field-sizing: content', 'field-sizing: fixed ')));
  const box = page.locator('textarea').first();
  assert.equal(await box.evaluate((b: HTMLTextAreaElement) => b.rows), 1);
  await box.fill('word '.repeat(60));
  assert.ok(await box.evaluate((b: HTMLTextAreaElement) => b.rows > 2 && b.scrollHeight <= b.clientHeight));
  await page.close();
});

test('only an equation wider than the page takes a Tab stop, and it has a name', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  await page.goto(save('equation.html', toPage(read(LONG), 'Long.docx')));
  const stops = () => page.$$eval('.equation', (all) => all.map((e) => [e.getAttribute('tabindex'), e.getAttribute('aria-label')].join()));
  assert.deepEqual(await stops(), [',', ',']);
  await page.setViewportSize({ width: 320, height: 256 }); // what is left of 1280 by 1024 at 400% zoom
  await page.waitForFunction(() => document.querySelector('.equation')!.hasAttribute('tabindex'));
  assert.deepEqual(await stops(), ['0,Equation', '0,Equation']);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.close();
});

test('axe finds nothing in light, dark, forced colours and at 400% zoom, and nothing is cut off', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
  const context = await browser.newContext({ bypassCSP: true }); // only so axe can be put in; the page itself refuses other scripts
  const page = await context.newPage();
  for (const [name, html] of [['sample', toPage(fixedSample(), 'Sample.docx')], ['cells', toPage(read(BODY), 'Cells.docx')], ['long', toPage(read(LONG), 'Long.docx')]]) {
    await page.goto(save(`${name}-axe.html`, html));
    await page.addScriptTag({ content: axe });
    for (const look of [{ colorScheme: 'light' }, { colorScheme: 'dark' }, { forcedColors: 'active' }] as const) {
      for (const width of [1280, 320]) {
        await page.emulateMedia({ forcedColors: 'none', ...look });
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate(() => new Promise((done) => setTimeout(done, 50))); // the page hears of its new size a moment later
        assert.deepEqual(await page.evaluate(async () => (await (window as any).axe.run()).violations.map((v: any) => `${v.id}: ${v.nodes[0].html}`)), [], `${name} ${JSON.stringify(look)} ${width}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits ${width}`);
        // A black drawing on a see-through background needs its white paper in every theme.
        assert.deepEqual(await page.$$eval('img', (all) => all.filter((picture) => getComputedStyle(picture).backgroundColor !== 'rgb(255, 255, 255)').length), 0);
      }
    }
  }
  await context.close();
});

test('Chrome gives assistive technology the labels, headings, column names and math, in reading order', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  await page.goto(save('tree.html', toPage(fixedSample(), 'Sample.docx')));
  const { nodes } = await (await page.context().newCDPSession(page)).send('Accessibility.getFullAXTree');
  const named = (role: string) => nodes.filter((n) => !n.ignored && n.role?.value === role).map((n) => n.name?.value);
  const boxes = ['Blank 1, after Name', 'Blank 2, after Date', 'Blank 3, after x =', 'Blank 4, after or x =', 'Answer to 2. Find the value of the fraction with numerator x squared plus...', 'Blank 5, after Speed'];
  const cells = ['Answer for table 1, row 3, 1, Distance (m)', 'Answer for table 1, row 4, 2, Distance (m)'];
  assert.deepEqual(named('textbox').toSorted(), [...boxes, ...cells].toSorted()); // Chrome lists the tree level by level; the Tab key below checks the order
  assert.deepEqual(named('columnheader'), ['Time (s)', 'Distance (m)']);
  assert.deepEqual(named('heading'), ['Motion and Quadratics Practice', 'Part A: Solve', 'Part B: Reading a graph']);
  assert.deepEqual(['MathMLMath', 'MathMLFraction', 'MathMLSquareRoot'].map((role) => named(role).length), [3, 3, 1]);
  const stops: (string | null)[] = [];
  await page.locator('h1').click();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent));
  }
  assert.deepEqual(stops, [...boxes, 'Table 1', ...cells, 'Save my answers', 'Print or save as PDF', 'Clear my answers']);
  await page.close();
});

test('the engine gives the same blocks, words, problems and page in Chrome as in Node', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const core = (file: string) => JSON.stringify(new URL(file, import.meta.url).pathname);
  const result = await build({
    configFile: false, logLevel: 'silent', publicDir: false,
    plugins: [{
      name: 'entry',
      resolveId: (id) => (id === 'entry' ? '\0entry' : undefined),
      load: (id) => (id === '\0entry' ? `import base from ${core('../node_modules/speech-rule-engine/lib/mathmaps/base.json')}; import en from ${core('../node_modules/speech-rule-engine/lib/mathmaps/en.json')}; import { review, say, startSpeech } from ${core('listen.ts')}; import { readDocx } from ${core('read-docx.ts')}; import { toPage } from ${core('page.ts')}; const ready = startSpeech({ custom: async (locale) => ({ base, en })[locale] }); globalThis.engine = { ready, review, say, readDocx, toPage };` : undefined),
    }],
    build: { write: false, rollupOptions: { input: 'entry', output: { format: 'iife' } } },
  });
  const [chunk] = (result as Rollup.RollupOutput).output;
  const page = await browser.newPage();
  const asked: string[] = [];
  await page.route('**/*', (route) => (asked.push(route.request().url()), route.abort()));
  await page.setContent('<!doctype html><title>test</title>');
  await page.addScriptTag({ content: chunk.code });
  for (const bytes of [makeDocx(), makeDocx(BODY), readFileSync(new URL('fixtures/word16-equations.docx', import.meta.url))]) {
    const inChrome = await page.evaluate(async (base64) => {
      const { engine } = window as any;
      await engine.ready;
      const w = engine.readDocx(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
      return JSON.stringify({ w, review: engine.review(w), words: w.blocks.map((b: unknown) => engine.say(b)), html: engine.toPage(w, 'Test.docx') });
    }, Buffer.from(bytes).toString('base64'));
    const w = readDocx(new Uint8Array(bytes), DOMParser);
    assert.deepEqual(JSON.parse(inChrome), JSON.parse(JSON.stringify({ w, review: review(w), words: w.blocks.map((b) => say(b)), html: toPage(w, 'Test.docx') })));
  }
  const refused = await page.evaluate(() => { try { (window as any).engine.readDocx(new TextEncoder().encode('%PDF-1')); } catch (e) { return (e as Error).message; } });
  assert.match(refused ?? '', /This is a PDF/);
  assert.deepEqual(asked, []);
  await page.close();
});
