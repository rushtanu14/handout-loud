// The fixed texts of the student page: its one script and its one style sheet. On their own, so the server can allow the script without loading the engine.
import { FONT } from './font.ts';

export const SCRIPT = `(() => {
  const root = document.documentElement;
  const asItCame = root.cloneNode(true); // the file to save starts from this
  const at = (id) => document.getElementById(id);
  const [note, earlier, count, answers, copied, status] = ['note', 'earlier', 'count', 'answers', 'copied', 'status'].map(at);
  const own = [...document.querySelectorAll('[data-q][aria-label]')]; // the boxes of the worksheet
  const boxes = () => [...document.querySelectorAll('[data-q]')]; // also the page's own box for the name, and the answers from an earlier version

  // 1. What is typed stays in this browser, under the key of this very page: [title, { mark: [what the box is called, what is typed] }, when]
  // The mark is made of the words of the question (core/marks.ts). No page writes under the key of another one.
  const key = 'worksheet ' + root.dataset.sheet;
  const isCopy = root.dataset.sheet.includes(' '); // a saved file, which has its answers in it
  const isQuestion = (mark) => !/^(name$|form-)/.test(mark);
  let kept = true;
  try { localStorage.setItem('worksheet', ''); localStorage.removeItem('worksheet'); } catch { kept = false; }
  // Now and then Chrome gives a page from disk an empty store, and forgets what is typed into it. Loaded once more, the page gets the right one.
  if (history.state === 'again') history.replaceState(null, '');
  else if (kept && window.chrome && location.protocol === 'file:' && !localStorage.length) {
    history.replaceState('again', '');
    location.reload();
  }
  const read = (from) => {
    try {
      const set = JSON.parse(localStorage.getItem(from));
      return Array.isArray(set) ? set : [];
    } catch { return []; }
  };
  // The newest answers from another page that fit here. That page is another version of this worksheet, or it has the same title and half of the questions.
  const find = () => {
    let [found, last] = [null, -1];
    for (const other of Object.keys(localStorage)) {
      if (other === key || !/^worksheet \\S+$/.test(other)) continue; // what is typed into a saved file stays with that file
      const [title, all = {}, when = 0] = read(other);
      const asked = Object.keys(all).filter(isQuestion);
      const same = asked.filter(at);
      const isVersion = other.split('/')[0] === key.split('/')[0];
      const isLike = title === document.title && same.length * 2 >= Math.min(asked.length, own.filter((b) => isQuestion(b.id)).length);
      if ((isVersion || isLike) && when > last && same.some((mark) => all[mark][1].trim())) [found, last] = [all, when];
    }
    return found;
  };
  const fill = (all) => {
    for (const [mark, [name, words]] of Object.entries(all)) {
      if (!at(mark) && words) {
        const label = document.createElement('label');
        const box = Object.assign(document.createElement('textarea'), { id: mark, rows: 2 });
        box.dataset.q = name;
        label.append(name, box);
        earlier.append(label);
        earlier.hidden = false;
      }
      if (at(mark) && at(mark).value !== words) at(mark).value = words;
    }
  };
  const keep = (typed) => {
    try {
      const all = read(key)[1] ?? {};
      for (const b of boxes()) all[b.id] = [b.dataset.q + (b.dataset.asks ? ', "' + b.dataset.asks + '"' : ''), b === typed || !all[b.id] ? b.value : all[b.id][1]];
      localStorage.setItem(key, JSON.stringify([document.title, all, Date.now()]));
      // What the file has already needs no copy, or the next person at this computer would find it.
      if (Object.entries(all).every(([mark, [, words]]) => words === (at(mark)?.defaultValue ?? ''))) localStorage.removeItem(key);
      kept = true;
    } catch { kept = false; }
  };

  // 2. What the page says about it. The line on top tells of answers from before, and has one button: 'fresh' to clear them, or 'bring' to fill in those of another page.
  let [line, button] = [''];
  const about = (words, { name }) => words + (name?.[1].trim() ? ' (name: ' + name[1].trim() + ').' : '.');
  const load = () => {
    const mine = read(key)[1] ?? {};
    fill(mine);
    // Settled when the page opens, so nobody hears it again while typing.
    if (button === undefined && Object.values(mine).some(([, words]) => words.trim())) [line, button] = [about('Answers typed here before are filled in', mine), 'fresh'];
    button ??= isCopy ? '' : 'bring';
    if (button !== 'bring') return;
    const other = find();
    line = other ? about('This browser has answers from a worksheet like this one', other) : '';
  };
  const say = (words, place = status) => { place.textContent = words; place.scrollIntoView({ block: 'nearest' }); };
  const linkTo = (b, words) => Object.assign(document.createElement('a'), { href: '#' + b.id, textContent: words });
  let shown;
  const show = () => {
    // Where the style sheet cannot do it, a box gets rows until its whole answer shows, on screen and on paper.
    if (!CSS.supports('field-sizing', 'content')) boxes().forEach((b) => { while (b.rows < 60 && b.scrollHeight > b.clientHeight) b.rows++; });
    const words = !kept ? 'This view does not keep your answers. When you are done, press Get my answers ready at the end of the page.' : [line, earlier.hidden ? '' : 'Answers to questions that changed are at the end of the page.'].join(' ').trim();
    if (note.textContent !== words) note.textContent = words;
    ['fresh', 'bring'].forEach((id) => { at(id).hidden = !kept || !line || button !== id; });
    at('kept').hidden = !kept;
    if (!at('ready').hidden) answers.value = asText();
    const empty = own.filter((b) => !b.value.trim());
    const noName = !own.includes(at('name')) && !at('name').value.trim();
    const now = [noName, ...empty.map((b) => b.id)].join();
    if (now === shown) return; // so a link that has the focus stays
    shown = now;
    const names = empty.slice(0, 8).map((b) => b.dataset.q.replace(/^(Question|Blank|Equation blank)\\b/, (word) => word.toLowerCase()).replace(/\\.+$/, ''));
    const comma = names.join().split(',').length > names.length ? '; ' : ', '; // "question 1, blank 1 of 2; question 3"
    const links = names.flatMap((name, i) => [i ? comma : ' Empty: ', linkTo(empty[i], name)]);
    if (empty.length > 8) links.push(' and ' + (empty.length - 8) + ' more');
    if (own.length) links.unshift('Answered: ' + (own.length - empty.length) + ' of ' + own.length + '.');
    count.replaceChildren(...links, empty.length ? '.' : '', ...(noName ? [' ', linkTo(at('name'), 'Your name'), ' is not filled in.'] : []));
  };
  const asText = () => {
    const lines = (old) => boxes().filter((b) => earlier.contains(b) === old && (!old || b.value.trim())).map((b) => b.dataset.q + (/[.?!]$/.test(b.dataset.q) ? ' ' : ': ') + (b.value.trim() || '(empty)'));
    const old = lines(true);
    return [document.title, '', ...lines(false), ...(old.length ? ['', earlier.querySelector('h2').textContent, ...old] : [])].join('\\n');
  };

  // 3. The buttons. In a preview that blocks downloads and printing the page cannot know whether they worked, so it never says so.
  let isOnTop; // whether the button that was pressed stands on top, or at the end
  // What the line on top told is over. It goes with its button, so from there the focus goes to the first box.
  const done = (words) => {
    line = button = '';
    show();
    if (!isOnTop) return say(words);
    status.textContent = words;
    boxes()[0].focus();
  };
  const onPress = {
    bring: () => {
      isOnTop = true;
      fill(Object.fromEntries(Object.entries(find() ?? {}).filter(([mark]) => !at(mark)?.value))); // what is typed here already stays
      boxes().forEach(keep);
      done('The answers are filled in.');
    },
    fresh: () => { onPress.clear(); isOnTop = true; },
    get: () => {
      at('ready').hidden = false;
      copied.textContent = '';
      answers.value = asText();
      answers.focus();
      answers.setSelectionRange(0, answers.value.length); // select() is not enough on an iPhone
    },
    copy: () => {
      onPress.get();
      if (!document.execCommand('copy')) return say('This view does not let a button copy. Your answers are selected, so press ' + keys + '.', copied);
      at('copy').focus();
      say('Copied. Now paste it into Classroom or an email.', copied);
    },
    save: () => {
      const copy = asItCame.cloneNode(true);
      copy.querySelector('#earlier').replaceWith(earlier.cloneNode(true));
      for (const b of boxes()) copy.querySelector('[id="' + b.id + '"]').defaultValue = b.value;
      copy.dataset.sheet = root.dataset.sheet.split(' ')[0] + ' ' + Date.now().toString(36) + Math.random().toString(36).slice(2);
      // The time keeps a second file from getting a name the browser changes, so the message names the right one.
      const clean = (words, most) => words.replace(/[^\\p{L}\\p{M}\\p{N}]+/gu, ' ').trim().slice(0, most).trim();
      const file = [clean(document.title, 60), clean(at('name').value, 40), new Date().toTimeString().slice(0, 8).replaceAll(':', '-')].filter(Boolean).join(' ') + '.html';
      const href = URL.createObjectURL(new Blob(['<!DOCTYPE html>\\n', copy.outerHTML], { type: 'text/html' }));
      Object.assign(document.createElement('a'), { href, download: file }).click();
      setTimeout(() => URL.revokeObjectURL(href), 60000);
      say('Look in your downloads for ' + file + '. If it is not there, press Get my answers ready instead. Your answers are still on this page.');
    },
    print: () => {
      let opened = false;
      addEventListener('beforeprint', () => { opened = true; }, { once: true });
      print();
      if (!opened) say('If nothing opened, this view cannot print. Press Get my answers ready instead.');
    },
    clear: () => { isOnTop = false; at('sure').showModal(); },
    no: () => at('sure').close(),
    yes: () => {
      at('sure').close();
      boxes().forEach((b) => { b.value = ''; keep(b); });
      earlier.querySelectorAll('label').forEach((label) => label.remove());
      earlier.hidden = true;
      copied.textContent = '';
      done('All answers are cleared.');
    },
  };
  Object.entries(onPress).forEach(([id, act]) => at(id).addEventListener('click', act));
  count.addEventListener('click', (e) => {
    const box = e.target.hash && at(e.target.hash.slice(1));
    if (!box) return;
    e.preventDefault(); // inside a preview the link would leave the page
    box.focus();
    box.scrollIntoView({ block: 'center' });
  });
  const keys = /^Mac/.test(navigator.platform) ? 'Command C' : 'Control C';
  at('how').textContent = 'Press ' + (matchMedia('(hover: none)').matches ? 'Copy' : keys) + ', then paste it into Classroom or an email.';

  // 4. A box can cut its answer off on paper, so every answer is printed as words in its place.
  addEventListener('beforeprint', () => boxes().forEach((b) => { if (b.value) b.after(Object.assign(document.createElement('ins'), { textContent: b.value })); }));
  addEventListener('afterprint', () => document.querySelectorAll('ins').forEach((words) => words.remove()));

  // 5. An equation or a table wider than the page scrolls by itself. Only then does it need a place in the Tab order, and the equation a name.
  const reach = () => document.querySelectorAll('.equation, .wide-table').forEach((e) => {
    const long = e.scrollWidth > e.clientWidth;
    const needs = { tabindex: 0, ...(e.matches('.equation') && { role: 'group', 'aria-label': 'Equation' }) };
    Object.entries(needs).forEach(([name, value]) => long ? e.setAttribute(name, value) : e.removeAttribute(name));
  });
  reach();
  document.fonts.ready.then(reach); // the typeface makes the words wider or narrower
  addEventListener('resize', reach);
  // In a table that scrolls, the browser brings only the start of a box into view.
  document.addEventListener('focusin', (e) => { if (e.target.closest('td')) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });

  at('hand-in').hidden = false;
  const refresh = () => {
    try { if (kept) load(); } catch {} // what cannot be read stays where it is
    show();
  };
  refresh();
  addEventListener('storage', (e) => { if (e.key === key && !e.newValue) { boxes().forEach((b) => { b.value = b.defaultValue; }); line = button = ''; } }); // cleared in another tab
  ['storage', 'focus', 'pageshow'].forEach((event) => addEventListener(event, refresh)); // the same page may be open in another tab
  document.addEventListener('input', (e) => { copied.textContent = status.textContent = ''; keep(e.target); show(); });
  addEventListener('beforeunload', (e) => { if (!kept && boxes().some((b) => b.value !== b.defaultValue)) e.preventDefault(); });
})();`;

/** The most lines an empty box starts with. It grows with the answer. */
export const MOST_ROWS = 8;

export const STYLE = `
@font-face { font-family: "Atkinson Hyperlegible Next"; font-weight: 200 800; src: url(data:font/woff2;base64,${FONT}) format("woff2"); }
/* Not with light-dark(): on an iPad without the updates of 2024 the boxes would have no edges. */
:root { color-scheme: light dark; --ink: #1b1a16; --paper: #fff; --desk: #ebebe8; --edge: #5c5c56; --link: #0b4fb3; background: var(--desk); }
@media screen and (prefers-color-scheme: dark) { :root { --ink: #f0f0ec; --paper: #20201c; --desk: #131311; --edge: #a5a5a0; --link: #9cc4ff; } }
* { box-sizing: border-box; }
body { font: 1.125rem/1.6 "Atkinson Hyperlegible Next", system-ui, sans-serif; margin: 0; padding: clamp(0rem, (100vw - 48rem) / 2, 2.5rem); color: var(--ink); overflow-wrap: break-word; } /* up to 768 pixels wide, as in the preview, the paper fills it */
/* A sheet of paper, as wide as its text. Only a wide table makes it wider. */
main { width: fit-content; min-width: min(50rem, 100%); max-width: 100%; margin: 0 auto; padding: clamp(1.25rem, 5vw, 3.5rem); background: var(--paper); border-radius: 4px; box-shadow: 0 1px 2px #0003, 0 12px 32px #0001; }
main > *, main > textarea { max-width: 43rem; }
h1, h2, h3, h4, h5, h6 { line-height: 1.2; margin: 2.75rem 0 1rem; }
h1 { font-size: 2.125rem; letter-spacing: -.01em; }
main > :first-child { margin-top: 0; }
ol, ul { padding-left: 2.25rem; }
li::marker { font-weight: 700; }
a { color: var(--link); }
input, textarea, button { font: inherit; color: inherit; background: var(--paper); border: 2px solid var(--edge); border-radius: 4px; padding: .3rem .6rem; max-width: 100%; min-height: 2.75rem; scroll-margin: .5rem; }
input, textarea { field-sizing: content; }
input { margin: .25rem .2rem .25rem 0; min-width: min(11rem, 100%); }
/* A word never stands at the end of one line with its box on the next. */
.with-box:not(td *) { display: inline-flex; align-items: baseline; max-width: 100%; white-space: pre; }
/* Nor does a problem that stands beside another one. */
.problem { display: inline-block; max-width: 100%; margin-right: 1.5rem; }
.problem:has(textarea) { display: block; margin-right: 0; }
:is(.with-box, .problem):not(td *) > input { min-width: 11rem; }
@media (max-width: 30rem) { .with-box:not(td *) { flex-wrap: wrap; } :is(.with-box, .problem):not(td *) > input { min-width: 8rem; } }
textarea { display: block; width: 100%; margin: .5rem 0; resize: none; }
${Array.from({ length: MOST_ROWS - 1 }, (_, i) => `[rows="${i + 2}"] { min-height: ${(i + 2) * 1.8 + 0.85}rem; }`).join('\n')}
td :is(input, textarea) { min-width: 9rem; margin: 0; }
td input { max-width: 16rem; }
td textarea { contain: inline-size; } /* so no column moves while somebody types */
tr:has(> :nth-child(6)) :is(input, textarea) { min-width: 5rem; }
button { padding: .3rem 1rem; margin: 0 .5rem .5rem 0; cursor: pointer; }
:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; box-shadow: 0 0 0 2px var(--paper); }
[role=status] { font-weight: 700; }
[role=status]:empty { margin: 0; }
#above button { margin: .5rem 0 0; }
#earlier label { display: block; margin: 1rem 0; }
#hand-in { margin-top: 3.5rem; border-top: 2px solid var(--ink); }
#hand-in h2 { margin-top: 1.5rem; }
#get { font-weight: 700; color: var(--paper); background: var(--ink); border-color: var(--ink); margin-bottom: 1rem; }
#ready { margin-bottom: 1.5rem; }
#answers { max-height: 24rem; }
#kept { margin-bottom: 0; }
dialog { color: inherit; background: var(--paper); border: 2px solid var(--ink); border-radius: 4px; padding: 1.25rem 1.5rem .75rem; max-width: min(28rem, 100% - 2rem); }
dialog p { margin: 0 0 1rem; font-weight: 700; }
dialog::backdrop { background: #0009; }
@media (pointer: coarse) { #count { line-height: 2.75rem; } #count a { padding-block: .65rem; } }
.wide-table { overflow-x: auto; margin: 1rem 0; width: fit-content; max-width: 100%; }
.wide-table:has(textarea) { min-width: min(43rem, 100%); }
.wide-table:has(textarea) table { width: 100%; }
table { border-collapse: collapse; }
th { background: var(--desk); }
th, td { border: 1px solid var(--edge); padding: .4rem .8rem; text-align: left; vertical-align: top; overflow-wrap: normal; }
th p, td p { margin: 0; }
li { margin: .5rem 0; }
.own { list-style: none; }
.equation { overflow-x: auto; overflow-y: hidden; padding: .25rem 0; }
span.equation { display: inline-block; max-width: 100%; vertical-align: middle; }
.equation label { display: inline-block; margin-top: .75rem; }
.equation input { min-width: 11rem; }
.frame { border: 1px solid var(--edge); padding: .3rem .8rem; margin: 1rem 0; }
img { max-width: 100%; height: auto; background: #fff; forced-color-adjust: none; }
td img { max-width: calc(100vw - 5rem); }
.ink { color: light-dark(oklch(.47 var(--c, .16) var(--h)), oklch(.82 var(--c, .12) var(--h))); }
mark { color: inherit; background: light-dark(oklch(.91 var(--c, .1) var(--h)), oklch(.4 var(--c, .08) var(--h))); }
.red { --h: 27; } .orange { --h: 60; } .brown { --h: 55; --c: .06; } .yellow { --h: 100; } .green { --h: 145; } .blue { --h: 255; } .purple { --h: 300; } .pink { --h: 350; } .grey { --h: 0; --c: 0; }
@media (forced-colors: active) { mark { color: MarkText; background: Mark; } #get { color: ButtonText; background: ButtonFace; } }
@media print {
  :root { color-scheme: light; background: none; }
  body, main { width: auto; padding: 0; box-shadow: none; }
  main > * { max-width: none; }
  #above, #hand-in, dialog { display: none; }
  :is(input, textarea):has(+ ins) { display: none; }
  ins { white-space: pre-wrap; }
  .with-box:has(ins) { display: inline; white-space: normal; }
  textarea + ins { display: block; }
  :focus-visible { outline: none; }
  li, tr, img { break-inside: avoid; }
  .wide-table, .equation { overflow: visible; width: auto; max-width: none; }
  td img { max-width: 100%; }
  th, td { padding: .2rem .35rem; }
  td textarea { overflow-wrap: anywhere; }
  td :is(input, textarea), tr:has(> :nth-child(6)) :is(input, textarea) { min-width: 3rem; padding: .2rem; }
  tr:has(> :nth-child(6)) { font-size: .85em; }
}
`;

// sha256 of the two texts above, checked by a test, so a changed script cannot run by accident.
export const SCRIPT_HASH = 'LTAko4JhftYRut4KTJ5TtQGYZoSUR/KX7Z1bvJ3vccE=';
export const STYLE_HASH = 'cnyhtOCpG2iesiYJyO6L3dImkGjKArVFtQ4QEwhakDg=';
