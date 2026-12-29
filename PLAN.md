# Plan

## What this is for

A worksheet can look right and still leave a student with nothing to work with. A blank made of underscores is silent in
a screen reader. So is an equation pasted as a picture. "Use the red line" says nothing to someone who cannot see the
line. Whoever made the page cannot tell, because on paper it is all there.

Handout Loud lets a teacher hear the worksheet first, fix each spot where it is, and hand out one web page for the whole class.

1. **A classroom teacher** with a blind or low-vision student this term, a worksheet due tomorrow, ten minutes, a school
   laptop, and no idea what a screen reader sounds like.
2. **A teacher of students with visual impairments**, who adapts many of these files a week and wants the slow parts done.
3. **The student**, who opens the finished page with a keyboard and a screen reader, answers and hands it in.

## What it does

- Everything happens in the browser. No account and no upload. There is a sample worksheet to try.
- The browser keeps up to 20 worksheets with their fixes, until it clears them. The start page lists them with what is left to do
  in each, and each can be forgotten.
- The teacher's own page is the screen. Yellow domes lie where a student would miss something, and a dark band below says
  in large type what is heard. A press on a line goes there, and the play button reads it, only ever with a voice that is on the
  device.
- Checks that give a reason and a fix in place: silent blanks, signs such as ~ and [ ] that are left out, pictures with no
  description, math typed as text, pictures that are really equations, bold text posing as a heading, directions that rely
  on color, position, how words look or a pen, words about a picture that is not in the file, words and columns that are only
  set apart by space, a title where the names of the columns should be, lines a), b), c) that may be choices or parts, gaps such
  as "c_t" that may be a place to write.
- Two piles. What is certain takes one press, and each kind can be heard before and after: the answer boxes, typed math whose
  raised letters are in the file, minus signs, ratios, analogies, long division, word lists, matching columns, and headings. The
  rest asks the teacher, one spot at a time, in a form that hangs from the strip it is about.
- A line or a table that is no place to answer can lose its boxes, and get them back. An answer key gets none.
- One list decides what is missing: the spots, the lines that ask something and have no box, and the parts of the file that could
  not be read. A sheet with no place to answer is on it too, until a line gets a box or the teacher says that they only read it.
  The sheet, the end and the start page go by it, and nothing is called ready while something is on it.
- The light goes off: the same worksheet as a black screen and a voice. The teacher answers a question by ear, and finds the
  answer in ink on the page when the light comes back.
- The finished page is there to try before it is saved.
- Word's own equations are read from the file. Anything unsure is shown, never hidden. What is certain
  is written with one press, and the teacher types or checks the rest. The app may suggest an equation for typed math, and never
  makes up a description.
- One file for the student: real headings, math a screen reader can say, a named box for every answer, and a button that
  gets the answers ready to paste into Classroom or an email. It works offline, and in a preview without downloads.
- A copy of the Word file with the same fixes in it, for the specialist who works with the file itself. Nothing else in it
  is changed. A line that cannot be fixed safely is left as it was and named. Comments, tracked changes and hidden words stay in
  it, and the teacher is told so once.

## What it leaves out

- PDFs, scans and photos. The README names tools that do these.
- Descriptions or equations written by a language model.
- Answer boxes in the Word file. They are only on the student page.
- Accounts, share links, and worksheets stored anywhere but in the teacher's own browser.
- Separate previews for JAWS, VoiceOver and ChromeVox.
- A score, a badge or the word "compliant".
- Chemistry, charts, SmartArt and languages other than English. The page about the limits says so, and a chart or SmartArt in a
  file is named as a part that could not be read.

## What it does not claim

- That it sounds exactly like a screen reader. The words come close to NVDA at its default settings: when the real
  one read two test pages, 108 of 138 lines were the same.
- That it helps blind students. Nobody blind has tried it yet. That is the first thing to do next.
- That a teacher manages it in five minutes, as "Done means" below asks. No teacher has tried it yet.
- That it finds every direction that only works by eye. It finds many.
- That it works with Google Docs files. Nobody has tested one.
- That Word opens the copy without a complaint. None has been opened in Word itself yet.
- That it is the first of its kind. The README links six others.

## How it looks

The yellow domed paving at the edge of a train platform tells a person who cannot see it: stop, there is something here.
Handout Loud uses the same mark for the same reason. Wherever the worksheet goes silent, the page shows a strip of yellow
domes. When the spot is fixed, the strip becomes words or a named answer box. That strip is the one thing to remember, so
everything around it stays plain.

The first version had the page on one side and the words on the other. Teachers would have had to look back and forth between
two columns, so it was built again as one sheet of paper that you listen to.

- **Colors:** concrete gray behind, paper for how it looks, ink for text and buttons, and one tactile yellow that marks
  what a blind student would miss, and nothing else but the name. Yellow is never text on a light surface. Nothing is said by
  color alone. The values are in `web/index.css`, for light and dark.
- **Type:** Atkinson Hyperlegible Next, drawn by the Braille Institute for readers with low vision. The spoken words are
  the largest thing on the page.
- **Movement:** the mark that follows the voice, domes that sink back into the paper when a spot is fixed, and the light that
  goes off and on. All of it stops when the computer asks for less motion.
- **Words:** plain and short, for a busy teacher. No guilt and no inspiration. Blind people are readers and students here,
  never a cause.

The bar for access is higher than for anything else. Every control has a name and works from the keyboard, targets are 44
pixels on touch, the spoken words have a contrast of 7:1, and at 400% zoom nothing is cut off. Nothing plays until it is asked to,
so the page never talks over a screen reader.

## How it is put together

```
core/     the engine. No network, no page. Runs in the browser and in Node tests.
  types.ts      the shapes everything else is built on
  omml.ts       Word math -> MathML. Reports what it does not understand.
  mathml.ts     safeMathml(source): the one gate every equation passes before it is part of a page
  read-docx.ts  readDocx(bytes, DOMParser?) -> Worksheet
  ink.ts        the colors in a Word file, to find words that nobody can see on the paper
  text.ts       finds blanks and typed math in the words of a block
  signs.ts      which signs of a line are lost on a listener, and what they mean in words
  gaps.ts       what may be a gap to fill in and may be nothing: "c_t", or a wide space in a sentence
  spaced.ts     words in a row and matching columns that are only set apart by space, and the same with commas or one under the other
  questions.ts  which lines are open questions, choices or parts, and which question a box belongs to
  boxes.ts      boxesOf(blocks) -> every answer box and its name, the same for the page and the words heard
  listen.ts     startSpeech(), hear(block, { level?, boxes? }) -> what is said and what is silent, say(...) -> its words,
                problems(block), review(worksheet)
  fix.ts        applyFix(worksheet, path, fix) -> a new Worksheet, blockAt(worksheet, path)
  raised.ts     typed math with raised or lowered letters, or a sum with brackets -> an equation, or nothing where it could
                mean something else
  groups.ts     groupsOf(worksheet, boxes) -> what one press can fix, and what only the teacher can
  page.ts       toPage(worksheet, fileName) -> one html file for the student
  student.ts    the script and the styles of that file
  font.ts       the typeface, as text, so it travels inside that file
  marks.ts      which question every answer box belongs to, so an answer comes back to the same question or to none
  write-docx.ts writeDocx(bytes, steps, DOMParser?) -> the same .docx with the fixes in it, and the places it left alone
  to-omml.ts    MathML -> Word math, for the equations the teacher typed
  sample.ts     builds the sample worksheet as a real .docx
  compare.ts    counts how many equations match what MathCAT says and texmath reads
web/      React, Tailwind, Base UI, Phosphor icons
  pages/workspace.tsx   one worksheet, put together from the parts below
  lib/bench.ts          everything that page knows and can do. All its parts show this one state
  lib/missing.ts        the one list of what is still missing
  components/sheet.tsx  the drawn page with its domes, column.tsx the two piles, line-work.tsx and fix.tsx the forms, band.tsx
                        what is heard, lines.tsx the same worksheet as a list for small screens
  components/dark.tsx   the light off, light.tsx what the teacher did there, finish.tsx the page to hand out
  components/lamp/      the start page
server/   a small Hono server: the built page, strict headers, /health. It stores nothing. The rules in policy.ts are also
          written into the page when it is built.
video/    the demo film, made from the real app
proof/    two pages for the real NVDA to read on one of GitHub's Windows machines, what it
          said, and the count of the lines that are the same
public/sample.docx   the sample, written by `node core/sample.ts`
```

`review(worksheet)` returns `{ blocks: { block, path, problems }[], file: Problem[] }`.

## Done means

- A teacher who has never used a screen reader goes from file to student page in under five minutes with the sample,
  without help.
- The whole tool and the student page work with the keyboard alone, and axe finds nothing in either.
- Nothing is asked of any other site, and the worksheet is sent nowhere. The browser tests fail if another site is asked for
  anything.
- Fixing a spot changes the words that are heard at once, and undo puts it back.
- The student page gives its answers as text, and as a file that opens again with the answers in it, offline. In a
  corrected worksheet no answer stands under another question.
- Broken, huge, password-protected, old .doc, .pdf and empty files each get one plain sentence that says what to do.
