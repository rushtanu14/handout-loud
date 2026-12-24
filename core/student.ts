// The fixed texts of the student page: its one script and its one style sheet. On their own, so the server can allow the script without loading the engine.

export const SCRIPT = `(() => {
  const root = document.documentElement;
  const boxes = [...document.querySelectorAll('input, textarea')];
  const [note, status] = ['note', 'status'].map((id) => document.getElementById(id));
  const buttons = document.getElementById('buttons');
  const noScript = note.textContent;
  const key = 'worksheet ' + root.dataset.sheet;
  let kept = true;
  const keep = () => {
    // Answers that are in the file already get no copy, or the next person at this computer would find them.
    try { boxes.every((b) => b.value === b.defaultValue) ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(boxes.map((b) => b.value))); kept = true; } catch { kept = false; }
    note.textContent = kept ? 'Your answers stay in this browser until you press Save my answers at the end of the page. On a shared computer, press Clear my answers before you leave.' : 'This browser cannot keep your answers. Press Save my answers at the end of the page before you close it.';
  };
  try {
    const old = JSON.parse(localStorage.getItem(key));
    if (old.length === boxes.length) boxes.forEach((b, i) => { b.value = old[i]; });
  } catch {}
  keep();
  // Where the style sheet cannot do it, a box gets rows until its whole answer shows, on screen and on paper.
  const fit = (b) => { while (b.rows < 60 && b.scrollHeight > b.clientHeight) b.rows++; };
  if (!CSS.supports('field-sizing', 'content')) {
    boxes.forEach(fit);
    document.addEventListener('input', (e) => fit(e.target));
  }
  // A box can cut its answer off on paper, so every answer is printed as words in its place.
  addEventListener('beforeprint', () => boxes.forEach((b) => { if (b.value) b.after(Object.assign(document.createElement('ins'), { textContent: b.value })); }));
  addEventListener('afterprint', () => document.querySelectorAll('ins').forEach((words) => words.remove()));
  // An equation wider than the page scrolls by itself. Only then does it need a name and a place in the Tab order.
  const reach = () => document.querySelectorAll('.equation').forEach((e) => {
    const long = e.scrollWidth > e.clientWidth;
    Object.entries({ tabindex: 0, role: 'group', 'aria-label': 'Equation' }).forEach(([name, value]) => long ? e.setAttribute(name, value) : e.removeAttribute(name));
  });
  reach();
  addEventListener('resize', reach);
  const say = (words) => { status.textContent = words; status.scrollIntoView({ block: 'nearest' }); };
  let changed = false;
  document.addEventListener('input', () => { changed = true; status.textContent = ''; keep(); });
  addEventListener('beforeunload', (e) => { if (changed && !kept) e.preventDefault(); });
  buttons.hidden = false;
  document.getElementById('save').addEventListener('click', () => {
    const sheet = root.dataset.sheet;
    const who = document.querySelector('[data-name]').value;
    // The time keeps a second save from getting a name the browser changes, so the message below names the right file.
    const file = (document.title + ' ' + who).replace(/[^\\p{L}\\p{M}\\p{N}]+/gu, ' ').trim().slice(0, 100) + ' ' + new Date().toTimeString().slice(0, 8).replaceAll(':', '-') + '.html';
    boxes.forEach((b) => { b.defaultValue = b.value; });
    status.textContent = '';
    note.textContent = noScript;
    buttons.hidden = true;
    root.dataset.sheet = sheet.split(' ')[0] + ' ' + Date.now().toString(36) + Math.random().toString(36).slice(2);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['<!DOCTYPE html>\\n', root.outerHTML], { type: 'text/html' }));
    root.dataset.sheet = sheet;
    buttons.hidden = false;
    keep();
    link.download = file;
    link.click();
    document.getElementById('save').focus();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    changed = false;
    say('Your answers are in a file called ' + file + '. Look in your downloads, then hand in that file. This browser no longer keeps them.');
  });
  document.getElementById('print').addEventListener('click', () => print());
  document.getElementById('clear').addEventListener('click', () => {
    if (!confirm('Clear every answer on this page?')) return;
    boxes.forEach((b) => { b.value = ''; });
    keep();
    say('All answers are cleared.');
  });
})();`;

/** The most lines an empty box starts with. It grows with the answer. */
export const MOST_ROWS = 8;

export const STYLE = `
:root { color-scheme: light dark; --ink: light-dark(#1b1a16, #f0f0ec); --paper: light-dark(#fff, #20201c); --desk: light-dark(#ebebe8, #131311); --edge: light-dark(#5c5c56, #a5a5a0); --yellow: #fdc90a; background: var(--desk); }
* { box-sizing: border-box; }
body { font: 1.125rem/1.6 "Atkinson Hyperlegible Next", "Atkinson Hyperlegible", system-ui, sans-serif; margin: 0; padding: clamp(0rem, 5vw - 1.25rem, 2.5rem); color: var(--ink); overflow-wrap: break-word; }
/* A sheet of paper, as wide as its text. Only a wide table makes it wider. */
main { width: fit-content; min-width: min(50rem, 100%); max-width: 100%; margin: 0 auto; padding: clamp(1.25rem, 5vw, 3.5rem); background: var(--paper); border-radius: 6px; box-shadow: 0 1px 2px #0003, 0 12px 32px #0001; }
main > * { max-width: 43rem; }
h1, h2, h3, h4, h5, h6 { line-height: 1.2; margin: 2.75rem 0 1rem; }
h1 { font-size: 2.125rem; letter-spacing: -.01em; }
main > :first-child { margin-top: 0; }
ol, ul { padding-left: 2.25rem; }
li::marker { font-weight: 700; }
#note { padding: .75rem 1rem; background: var(--desk); border-radius: 6px; font-size: 1rem; }
a { color: light-dark(#0b4fb3, #9cc4ff); }
input, textarea, button { font: inherit; color: inherit; background: var(--paper); border: 2px solid var(--edge); border-radius: 6px; padding: .3rem .6rem; max-width: 100%; min-height: 2.75rem; }
input, textarea { field-sizing: content; }
input { margin: .25rem 0; min-width: min(11rem, 100%); }
textarea { display: block; width: 100%; margin: .5rem 0; }
${Array.from({ length: MOST_ROWS - 1 }, (_, i) => `[rows="${i + 2}"] { min-height: ${(i + 2) * 1.8 + 0.85}rem; }`).join('\n')}
td :is(input, textarea) { min-width: 9rem; margin: 0; }
tr:has(> :nth-child(6)) :is(input, textarea) { min-width: 5rem; }
button { padding: .3rem 1rem; margin: 0 .5rem .5rem 0; cursor: pointer; }
#hand-in { margin-top: 2.5rem; }
#status { margin-bottom: 0; }
#save { font-weight: 700; color: #1b1a16; background: var(--yellow); border-color: #1b1a16; }
:focus-visible { outline: 3px solid var(--ink); outline-offset: -2px; box-shadow: 0 0 0 5px var(--yellow); }
.wide-table { overflow-x: auto; margin: 1rem 0; width: fit-content; max-width: 100%; }
table { border-collapse: collapse; }
th { background: var(--desk); }
th, td { border: 1px solid var(--edge); padding: .4rem .8rem; text-align: left; vertical-align: top; overflow-wrap: normal; }
th p, td p { margin: 0; }
li { margin: .5rem 0; }
.own { list-style: none; }
.equation { overflow-x: auto; overflow-y: hidden; padding: .25rem 0; }
span.equation { display: inline-block; max-width: 100%; vertical-align: middle; }
.equation label { display: inline-block; margin-top: .75rem; }
.frame { border: 1px solid var(--edge); padding: .3rem .8rem; margin: 1rem 0; }
img { max-width: 100%; height: auto; background: #fff; forced-color-adjust: none; }
.ink { color: light-dark(oklch(.47 var(--c, .16) var(--h)), oklch(.82 var(--c, .12) var(--h))); }
mark { color: inherit; background: light-dark(oklch(.91 var(--c, .1) var(--h)), oklch(.4 var(--c, .08) var(--h))); }
.red { --h: 27; } .orange { --h: 60; } .brown { --h: 55; --c: .06; } .yellow { --h: 100; } .green { --h: 145; } .blue { --h: 255; } .purple { --h: 300; } .pink { --h: 350; } .grey { --h: 0; --c: 0; }
@media (max-width: 30rem) {
  main > p > .with-box, main > :is(ol, ul) > li > .with-box { display: inline-block; max-width: 100%; }
  main > p > .with-box > input, main > :is(ol, ul) > li > .with-box > input { min-width: 11rem; }
}
@media (forced-colors: active) { mark { color: MarkText; background: Mark; } #save { color: ButtonText; background: ButtonFace; } }
@media print {
  :root { color-scheme: light; background: none; }
  body, main { width: auto; padding: 0; box-shadow: none; }
  main > * { max-width: none; }
  #note, #hand-in, :is(input, textarea):has(+ ins) { display: none; }
  ins { white-space: pre-wrap; }
  textarea + ins { display: block; }
  :focus-visible { outline: none; }
  li, tr, img { break-inside: avoid; }
  .wide-table, .equation { overflow: visible; width: auto; max-width: none; }
  th, td { padding: .2rem .35rem; }
  td textarea { overflow-wrap: anywhere; }
  td :is(input, textarea), tr:has(> :nth-child(6)) :is(input, textarea) { min-width: 0; padding: .2rem; }
  tr:has(> :nth-child(6)) { font-size: .85em; }
}
`;

// sha256 of the two texts above, checked by a test, so a changed script cannot run by accident.
export const SCRIPT_HASH = 'ACHqmt5JPaRApqtLkaOl1Su3KUIRIjGb/AtpwYKw5Ug=';
export const STYLE_HASH = 'CGX6s2FBNSBPY6CiBwexicI91OfSJAbaFUVRgW8CEac=';
