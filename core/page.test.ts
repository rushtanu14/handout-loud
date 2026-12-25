// The student page in the installed Chrome, opened from disk. Skips if Chrome is missing.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';
import { type Browser, chromium, type Frame, type Page } from 'playwright-core';
import { build, type Rollup } from 'vite';
import { applyFix } from './fix.ts';
import { review, say, startSpeech } from './listen.ts';
import { fingerprint } from './marks.ts';
import { esc } from './omml.ts';
import { shortNames, toPage } from './page.ts';
import { readDocx } from './read-docx.ts';
import { M, makeDocx, p, run, style } from './sample.ts';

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
const values = (page: Page | Frame) => page.$$eval('main [data-q]', (boxes) => boxes.map((b) => (b as HTMLInputElement).value));
/** A page that is opened right after another one hears a moment later what was typed there. */
async function has(page: Page, expected: string[], why?: string): Promise<void> {
  for (let i = 0; i < 200 && JSON.stringify(await values(page)) !== JSON.stringify(expected); i++) await page.waitForTimeout(50);
  assert.deepEqual(await values(page), expected, why);
}
const press = (page: Page | Frame, name: string) => page.getByRole('button', { name, exact: true }).click();
const told = (page: Page | Frame, where = '#status') => page.locator(where).innerText();
const focused = (page: Page | Frame) => page.evaluate(() => document.activeElement!.id);
const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).length);
const download = async (page: Page, as: string) => {
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Save as a file')]);
  await file.saveAs(join(folder, as));
  return { name: file.suggestedFilename(), url: pathToFileURL(join(folder, as)).href };
};
/** A page with these lines. Lines that start with "# " are headings. */
const pageOf = (lines: string[], id?: string) => toPage(read(lines.map((line) => (line.startsWith('# ') ? p(run(line.slice(2)), style('Heading1')) : p(run(line)))).join('')), 'Practice.docx', id);
const cell = (t: string) => `<w:tc>${p(t && run(t))}</w:tc>`;
const BODY = [
  p(run('Living things')), p(run('1. Explain why cells divide.')), p(run('Part B', '<w:b/>')), p(run('Speed: ____ m/s')), p(M.math(M.r('x='), M.frac(M.r('___'), M.r('2')), M.r('+'), M.r('___'))),
  `<w:tbl><w:tr>${cell('Metal')}${cell('Symbol')}</w:tr><w:tr>${cell('Iron')}${cell('')}</w:tr></w:tbl>`,
].join('');

test('the policy allows exactly the one script and the one style sheet in the page, and the typeface is inside it', () => {
  const html = toPage(read(), 'Sample.docx');
  const hash = (tag: string) => createHash('sha256').update(new RegExp(`<${tag}>([^]*?)</${tag}>`).exec(html)![1]).digest('base64');
  assert.ok(html.includes(`content="default-src 'none'; img-src data:; font-src data:; style-src 'sha256-${hash('style')}'; script-src 'sha256-${hash('script')}'; base-uri 'none'; form-action 'none'"`));
  assert.equal(html.match(/<script/g)?.length, 1);
  assert.ok(!/ (?:style|on\w+)=/.test(html));
  const font = readFileSync(new URL('../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2', import.meta.url));
  assert.ok(html.includes(`base64,${font.toString('base64')}`), 'core/font.ts is the file of the package');
});

test('the boxes have short names in the list of answers, but never two the same', () => {
  const names = ['Name', 'Question 1, blank 1 of 2, after x =', 'Answer to 2. Find the speed.', 'Answer to 3a) Why?', 'Answer to Explain why.', 'Question 4, equation blank 2, in x equals blank 1', 'Equation blank 1, in y equals blank 1', 'Mass where Object is Book, table 1, row 2', 'Blank 1 of 2, after The sun is'];
  assert.deepEqual(shortNames(names), ['Name', 'Question 1, blank 1 of 2', 'Question 2', 'Question 3a', 'Explain why.', 'Question 4, equation blank 2', 'Equation blank 1', 'Mass where Object is Book', 'Blank 1 of 2, after The sun is']);
  const twice = ['Answer to 1. Why? Part A', 'Question 1, after x =, Part B', 'Mass for Book, table 1, row 2', 'Mass for Book, table 2, row 2'];
  assert.deepEqual(shortNames(twice), twice);
});

test('answers survive a refresh, come along in a saved file, and nothing but "Clear my answers" forgets them', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext();
  const page = await context.newPage();
  const asked: string[] = [];
  const errors: string[] = [];
  context.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) asked.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const sheet = save('sheet.html', toPage(read(BODY), 'Cells.docx'));
  await page.goto(sheet);
  assert.deepEqual(await page.evaluate(async () => (await document.fonts.load('1em "Atkinson Hyperlegible Next"')).map((font) => font.status)), ['loaded']);
  assert.equal(await page.locator('#note').isVisible(), false, 'nothing stands over the worksheet');
  const names = ['Name', 'Answer to 1. Explain why cells divide.', 'Speed', 'Equation blank 1, in x equals blank 1 over 2 plus blank 2', 'Equation blank 2, in x equals blank 1 over 2 plus blank 2', 'Symbol where Metal is Iron, table 1, row 2'];
  const typed = ['Ana Díaz', 'To grow.\nSecond "line" <b>&amp;', '</textarea><script>document.title="hacked"</script>', '"><img src=x>', '4', 'Fe'];
  for (const [i, name] of names.entries()) await page.getByRole('textbox', { name, exact: true }).fill(typed[i]);
  await page.reload();
  await has(page, typed);

  await page.setViewportSize({ width: 1280, height: 420 });
  const file = await download(page, 'done.html');
  assert.match(file.name, /^Cells Ana Díaz \d\d-\d\d-\d\d\.html$/); // the time, so a second file has a name of its own and not "(1)"
  assert.equal(await told(page), `Look in your downloads for ${file.name}. If it is not there, press Get my answers ready instead. Your answers are still on this page.`);
  assert.ok(await page.locator('#status').evaluate((said) => said.getBoundingClientRect().bottom <= innerHeight), 'where the file is can be read without scrolling');
  await page.reload();
  await has(page, typed);

  // On another computer: nothing kept in the browser, only the file.
  const other = await browser.newContext({ offline: true });
  const again = await other.newPage();
  await again.goto(file.url);
  assert.deepEqual([await values(again), await again.title(), await kept(again)], [typed, 'Cells', 0]);
  await again.getByLabel('Speed').fill('7');
  const second = await download(again, 'done2.html');
  const last = await other.newPage();
  await last.goto(second.url);
  assert.deepEqual(await values(last), typed.with(2, '7'));

  // In the same browser the file is a page of its own, for a teacher who opens one after the other.
  await page.goto(file.url);
  assert.deepEqual([await values(page), await kept(page)], [typed, 1]);
  await page.getByLabel('Name', { exact: true }).fill('Someone else');
  await page.goto(sheet);
  await has(page, typed);
  await page.goto(file.url);
  await has(page, typed.with(0, 'Someone else'));

  await page.goto(sheet);
  await press(page, 'Clear my answers');
  assert.equal(await focused(page), 'no', 'the button that changes nothing comes first');
  await press(page, 'Keep them');
  assert.deepEqual([await values(page), await focused(page)], [typed, 'clear']);
  await press(page, 'Clear my answers');
  await press(page, 'Yes, clear them');
  assert.deepEqual([await told(page), await focused(page)], ['All answers are cleared.', 'clear']);
  await page.reload();
  await has(page, typed.map(() => ''));
  assert.equal(await kept(page), 1, 'the file with "Someone else"');
  await page.goto(file.url);
  await press(page, 'Clear my answers');
  await press(page, 'Yes, clear them');
  await page.reload();
  await has(page, typed.map(() => ''), 'the answers in a file do not come back either');
  assert.deepEqual([asked, errors], [[], []]);
  await context.close();
  await other.close();
});

test('"Hand in" counts the boxes, leads to the empty ones, and gives every answer as text', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  await page.goto(save('hand-in.html', toPage(fixedSample(), 'Sample.docx')));
  const count = page.locator('#count');
  assert.equal(await count.innerText(), 'Answered: 0 of 8. Empty: Name; Date; question 1, blank 1 of 2; question 1, blank 2 of 2; question 2; question 3; Distance (m) where Time (s) is 1; Distance (m) where Time (s) is 2.');
  for (const [name, answer] of [['Name', 'Ana'], ['Date', 'Monday'], ['Question 1, blank 1 of 2, after x =', '2'], ['Question 3, after Speed', ' '], ['Distance (m) where Time (s) is 1, table 1, row 3', '1.5'], ['Distance (m) where Time (s) is 2, table 1, row 4', '3\nor so']]) await page.getByLabel(name, { exact: true }).fill(answer);
  assert.equal(await count.innerText(), 'Answered: 5 of 8. Empty: question 1, blank 2 of 2; question 2; question 3.');
  await page.getByRole('link', { name: 'question 2' }).press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement!.getAttribute('aria-label')), 'Answer to 2. Find the value of the fraction with numerator x squared plus...');
  await page.keyboard.type('5/3');
  await press(page, 'Get my answers ready');
  const text = 'Motion and Quadratics Practice\n\nName: Ana\nDate: Monday\nQuestion 1, blank 1 of 2: 2\nQuestion 1, blank 2 of 2: (empty)\nQuestion 2: 5/3\nQuestion 3: (empty)\nDistance (m) where Time (s) is 1: 1.5\nDistance (m) where Time (s) is 2: 3\nor so';
  const answers = page.getByLabel('Your answers as text');
  assert.deepEqual(await answers.evaluate((field: HTMLTextAreaElement) => [field.value, field.readOnly, document.activeElement === field, field.value.slice(field.selectionStart, field.selectionEnd) === field.value]), [text, true, true, true]);
  assert.match(await page.locator('#how').innerText(), /^Press (?:Control|Command) C, then paste it into Classroom or an email\.$/);
  await page.getByLabel('Question 3, after Speed').fill('1.5'); // after the text was made
  assert.equal(await answers.inputValue(), text.replace('Question 3: (empty)', 'Question 3: 1.5'));

  await press(page, 'Copy');
  assert.deepEqual([await told(page, '#copied'), await focused(page)], ['Copied. Now paste it into Classroom or an email.', 'copy']);
  await page.evaluate(() => { document.execCommand = () => false; });
  await press(page, 'Copy');
  assert.match(await told(page, '#copied'), /^This view does not let a button copy\. Your answers are selected, so press (?:Control|Command) C\.$/);
  assert.equal(await focused(page), 'answers');

  // A name that ends a sentence needs no colon, and the page's own box for the name is not one of the worksheet.
  await page.goto(save('own.html', pageOf(['Why is the sky blue?', 'Name a color: ____'])));
  assert.equal(await count.innerText(), 'Answered: 0 of 2. Empty: Why is the sky blue?, Name a color. Your name is not filled in.');
  await page.getByLabel('Answer to Why is the sky blue?').fill('The air.');
  await page.getByLabel('Name a color').fill('Red');
  await page.getByRole('link', { name: 'Your name' }).click();
  await page.keyboard.type('Bo');
  assert.equal(await count.innerText(), 'Answered: 2 of 2.');
  await press(page, 'Get my answers ready');
  assert.equal(await answers.inputValue(), 'Practice\n\nName: Bo\nWhy is the sky blue? The air.\nName a color: Red');

  // Sixty boxes: a list of eight is enough to go on with.
  await page.goto(save('sixty.html', pageOf(Array.from({ length: 60 }, (_, i) => `${i + 1}. Solve ${i + 2}x = 60. x = ____`))));
  assert.match(await count.innerText(), /^Answered: 0 of 60\. Empty: question 1, question 2, .*question 8 and 52 more\. Your name/);
  await press(page, 'Get my answers ready');
  assert.equal((await answers.inputValue()).match(/\(empty\)/g)!.length, 61);
  await page.close();
});

const FIVE = ['1. Solve 2x = 8. x = ____', '2. Solve 3x = 15. x = ____', '3. Solve x + 4 = 10. x = ____', '4. Why do we check an answer?', '5. What does the slope tell you?'];
const FOUR = ['1. Solve 2x = 8. x = ____', '2. Solve x + 4 = 10. x = ____', '3. Why do we check an answer?', '4. What does the slope tell you?'];

test('in a corrected worksheet every answer is at its own question, and the ones without a question are at the end', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext();
  const page = await context.newPage();
  // The second page comes from the same worksheet, from one opened on another computer, and from one with no id at all.
  for (const [n, [first, second]] of [['a', 'a'], ['a', 'b'], [undefined, undefined]].entries()) {
    const [old, corrected] = [save(`five-${n}.html`, pageOf(FIVE, first)), save(`four-${n}.html`, pageOf(FOUR, second))];
    await page.goto(old);
    const typed = ['Ana', '4', '5', '6', 'To be sure.', 'How steep it is.'];
    for (const [i, box] of (await page.locator('main [data-q]').all()).entries()) await box.fill(typed[i]);
    await page.goto(corrected);
    await has(page, ['Ana', '4', '6', 'To be sure.', 'How steep it is.', '5']);
    const gone = page.getByLabel('Question 2, "Solve 3x = 15. x = blank"', { exact: true });
    assert.equal(await gone.inputValue(), '5'); // the last one, at the end of the page
    assert.equal(await page.locator('#note').innerText(), 'This worksheet has changed since you started. Your answers to the questions that changed are at the end of the page.');
    assert.ok((await page.locator('#count').innerText()).startsWith('Answered: 4 of 4.'));
    await press(page, 'Get my answers ready');
    assert.equal(await page.locator('#answers').inputValue(), 'Practice\n\nName: Ana\nQuestion 1: 4\nQuestion 2: 6\nQuestion 3: To be sure.\nQuestion 4: How steep it is.\n\nFrom an earlier version of this worksheet\nQuestion 2, "Solve 3x = 15. x = blank": 5');

    // They come along in a file, and what is changed there stays.
    const file = await download(page, `corrected-${n}.html`);
    const other = await browser.newContext();
    const again = await other.newPage();
    await again.goto(file.url);
    assert.equal(await again.getByLabel('Question 2, "Solve 3x = 15. x = blank"').inputValue(), '5');
    await other.close();

    // The old page still works, and so does the way back.
    await gone.fill('five');
    await page.goto(old);
    await has(page, typed.with(2, 'five'));
    assert.equal(await page.locator('#earlier').isVisible(), false);
    await page.getByLabel('Name', { exact: true }).fill('Ana Díaz');
    await page.goto(corrected);
    await has(page, ['Ana Díaz', '4', '6', 'To be sure.', 'How steep it is.', 'five']);
    assert.equal(await kept(page), 1, 'one worksheet, one set of answers');
    await press(page, 'Clear my answers');
    await press(page, 'Yes, clear them');
    assert.deepEqual([await gone.count(), await page.locator('#earlier').isVisible(), await kept(page)], [0, false, 0]);
  }

  // Two worksheets with one title and one line for the name are still two worksheets.
  const ticket = (...questions: string[]) => ['# Exit ticket', 'Name: ____  Date: ____  Period: ____', ...questions];
  const monday = save('monday.html', pageOf(ticket('1. Is 7 prime?', '2. Name a gas.'), 'monday'));
  await page.goto(monday);
  for (const box of await page.locator('main [data-q]').all()) await box.fill('mine');
  await page.goto(save('tuesday.html', pageOf(ticket('1. Is 9 prime?', '2. Name a metal.'), 'tuesday')));
  assert.deepEqual(await values(page), ['', '', '', '', '']);
  await page.goto(monday);
  await has(page, ['mine', 'mine', 'mine', 'mine', 'mine']);
  await context.close();
});

test('the same worksheet in two tabs keeps what is typed in both', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext();
  const [one, two] = [await context.newPage(), await context.newPage()];
  const url = save('tabs.html', pageOf(FIVE, 'a'));
  const box = (tab: Page, i: number) => tab.locator('main [data-q]').nth(i);
  for (const tab of [one, two]) await tab.goto(url);
  await box(one, 1).fill('4');
  await has(two, ['', '4', '', '', '', '']);
  await box(two, 2).fill('5');
  await has(one, ['', '4', '5', '', '', '']);
  // The corrected one from another computer takes the answers over when somebody types there, and the old one still shows them.
  await two.goto(save('tabs-2.html', pageOf(FOUR, 'b')));
  await has(two, ['', '4', '', '', '', '5']);
  assert.match(await one.evaluate(() => Object.keys(localStorage).join()), new RegExp(`^worksheet ${fingerprint('a')}$`), 'opening a page changes nothing');
  await box(two, 0).fill('Ana');
  await has(one, ['Ana', '4', '5', '', '', '']);
  assert.match(await one.evaluate(() => Object.keys(localStorage).join()), new RegExp(`^worksheet ${fingerprint('b')}$`));
  await context.close();
});

test('a browser that keeps nothing says so first, and the answers can still be handed in', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext();
  const page = await context.newPage();
  const url = save('nostore.html', pageOf(FIVE));
  await page.goto(url);
  await page.getByLabel('Name', { exact: true }).fill('Bo');
  assert.deepEqual([await page.locator('#note').isVisible(), await page.locator('#kept').isVisible()], [false, true]);

  // The browser stops keeping them on the way, for example when it is full. An older answer must not come back over a new one.
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; });
  await page.getByLabel('Name', { exact: true }).fill('Bo Li');
  assert.match(await page.locator('#note').innerText(), /^This view does not keep your answers\. When you are done, press Get my answers ready at the end of the page\.$/);
  assert.equal(await page.locator('#kept').isVisible(), false);
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  assert.equal((await values(page))[0], 'Bo Li');
  const [question] = await Promise.all([page.waitForEvent('dialog'), page.close({ runBeforeUnload: true })]);
  assert.equal(question.type(), 'beforeunload');
  await question.dismiss();
  await context.close();

  const blocked = await browser.newContext();
  await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('no'); } }));
  const other = await blocked.newPage();
  await other.goto(url);
  assert.match(await other.locator('#note').innerText(), /^This view does not keep your answers/);
  await other.getByLabel('Name', { exact: true }).fill('Bo');
  other.once('dialog', (d) => d.accept());
  await other.goto((await download(other, 'bo.html')).url);
  assert.equal((await values(other))[0], 'Bo');
  await blocked.close();
});

test('a sealed preview blocks storage, downloads and printing, and the answers still come out as text', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(save('preview.html', `<!doctype html><title>Preview</title><textarea aria-label="Email"></textarea><iframe title="Preview" sandbox="allow-scripts" width="900" height="700" srcdoc="${esc(pageOf(FIVE))}"></iframe>`));
  await page.frameLocator('iframe').locator('#note:visible').waitFor();
  const sealed = page.frames()[1];
  assert.match(await sealed.locator('#note').innerText(), /^This view does not keep your answers/);
  assert.equal(await sealed.locator('#kept').isVisible(), false);
  await sealed.getByLabel('Name', { exact: true }).fill('Ana');
  await sealed.getByRole('link', { name: 'question 2' }).click();
  await page.keyboard.type('5');
  const text = 'Practice\n\nName: Ana\nQuestion 1: (empty)\nQuestion 2: 5\nQuestion 3: (empty)\nQuestion 4: (empty)\nQuestion 5: (empty)';
  const email = page.getByLabel('Email');
  const paste = async () => {
    await email.fill('');
    await email.press('ControlOrMeta+v');
    return email.inputValue();
  };
  await press(sealed, 'Get my answers ready');
  await page.keyboard.press('ControlOrMeta+c');
  assert.equal(await paste(), text);
  await sealed.getByLabel('Name', { exact: true }).fill('Ana Díaz');
  await press(sealed, 'Copy');
  assert.equal(await told(sealed, '#copied'), 'Copied. Now paste it into Classroom or an email.');
  assert.equal(await paste(), text.replace('Ana', 'Ana Díaz'));
  await press(sealed, 'Print or save as PDF');
  assert.equal(await told(sealed), 'If nothing opened, this view cannot print. Press Get my answers ready instead.');
  await press(sealed, 'Save as a file');
  assert.match(await told(sealed), /^Look in your downloads for Practice Ana Díaz .*\. If it is not there, press Get my answers ready instead\./);
  await press(sealed, 'Clear my answers');
  await press(sealed, 'Yes, clear them');
  assert.deepEqual([await values(sealed), errors], [['', '', '', '', '', ''], []]);
  await page.close();
});

test('with scripts switched off the page says so, and offers no button that does nothing', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(save('noscript.html', toPage(read(BODY), 'Cells.docx')));
  assert.equal(await page.getByRole('button').count(), 0);
  assert.equal(await page.getByRole('heading', { name: /Hand in|earlier version/ }).count(), 0);
  assert.equal(await page.locator('#note').innerText(), 'This view cannot keep your answers. Download this file, then open it in a web browser.');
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
  for (const box of await page.locator('textarea[data-q]').all()) await box.fill('It was Monday, because the graph shows that the line is lowest there and rises for the rest of the week.');
  await page.getByLabel('Speed').fill('about twelve and a half');
  const cut = () => page.evaluate(() => [
    ...[...document.querySelectorAll('[data-q]')].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.getAttribute('aria-label')),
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
  await page.getByLabel('Speed').fill(long);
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
  for (const name of ['Date', 'Question 1, blank 2 of 2, after or x =']) {
    const box = page.getByLabel(name, { exact: true });
    assert.ok((await box.evaluate((el) => el.parentElement!.offsetHeight)) < 60, name);
    assert.equal(await box.evaluate((el) => el.parentElement!.textContent), name.endsWith('=') ? 'x = ' : 'Date: ');
    await box.fill('a long answer '.repeat(8));
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  await page.close();
});

test('in a table no column moves while somebody types, and Tab brings every box into view as a whole', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } }); // a small phone, or 400% zoom
  const row = (...cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`;
  await page.goto(save('columns.html', toPage(read(`<w:tbl>${row('Side', 'Surface area', 'Volume')}${row('1', '', '')}${row('2', '', '')}</w:tbl>`), 'Columns.docx')));
  const columns = () => page.$$eval('tr:first-child > *', (cells) => cells.map((c) => c.getBoundingClientRect().width));
  const empty = await columns();
  await page.locator('.wide-table').focus();
  for (const box of await page.locator('td textarea').all()) {
    await page.keyboard.press('Tab');
    const { left, right } = await box.evaluate((b) => {
      const [at, view] = [b, b.closest('.wide-table')!].map((e) => e.getBoundingClientRect());
      return { left: document.activeElement === b && at.left >= view.left, right: at.right <= view.right };
    });
    assert.deepEqual([left, right], [true, true], (await box.getAttribute('aria-label'))!);
    await page.keyboard.type('Water moves to the side with more salt.');
  }
  assert.deepEqual(await columns(), empty);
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

test('only an equation or a table wider than the page takes a Tab stop, and it has a name', async (t: TestContext) => {
  if (skip) return t.skip(skip);
  const page = await browser.newPage();
  await page.goto(save('equation.html', toPage(read(LONG), 'Long.docx')));
  const stops = () => page.$$eval('.equation, .wide-table', (all) => all.map((e) => [e.getAttribute('tabindex'), e.getAttribute('aria-label')].join()));
  assert.deepEqual(await stops(), [',', ',', ',Table 1']);
  await page.setViewportSize({ width: 320, height: 256 }); // what is left of 1280 by 1024 at 400% zoom
  await page.waitForFunction(() => document.querySelector('.equation')!.hasAttribute('tabindex'));
  assert.deepEqual(await stops(), ['0,Equation', '0,Equation', '0,Table 1']);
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
  const boxes = ['Name', 'Date', 'Question 1, blank 1 of 2, after x =', 'Question 1, blank 2 of 2, after or x =', 'Answer to 2. Find the value of the fraction with numerator x squared plus...', 'Question 3, after Speed'];
  const cells = ['Distance (m) where Time (s) is 1, table 1, row 3', 'Distance (m) where Time (s) is 2, table 1, row 4'];
  assert.deepEqual(named('textbox').toSorted(), [...boxes, ...cells].toSorted()); // Chrome lists the tree level by level; the Tab key below checks the order
  assert.deepEqual(named('columnheader'), ['Time (s)', 'Distance (m)']);
  assert.deepEqual(named('heading'), ['Motion and Quadratics Practice', 'Part A: Solve', 'Part B: Reading a graph', 'Hand in']);
  assert.deepEqual(['MathMLMath', 'MathMLFraction', 'MathMLSquareRoot'].map((role) => named(role).length), [3, 3, 1]);
  // With the keyboard alone: through the page, an answer in every box, then hand in.
  const stops: (string | null)[] = [];
  await page.locator('h1').click();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent));
    if (await page.evaluate(() => document.activeElement!.matches('[data-q]'))) await page.keyboard.type('5');
  }
  assert.deepEqual(stops, [...boxes, ...cells, 'Get my answers ready', 'Save as a file', 'Print or save as PDF', 'Clear my answers']);
  assert.equal(await page.locator('#count').innerText(), 'Answered: 8 of 8.');
  await page.keyboard.press('Enter');
  assert.equal(await focused(page), 'no');
  await page.keyboard.press('Escape');
  assert.equal(await focused(page), 'clear');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  assert.equal(await focused(page), 'answers');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.deepEqual([await focused(page), (await values(page)).join('')], ['copy', '55555555']);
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
