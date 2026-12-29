# Handout Loud

**Hear your Word worksheet before a student does.**

"Speed: ____ m/s". On paper, the blank is right there. NVDA, a free screen reader, says "Speed: m slash s" at its default
settings, so a blind student never learns that something was asked, and the teacher who made the page never finds out.

Handout Loud opens the Word file you already have and shows your own page. Yellow domes, like the ones at the edge of a train
platform, lie on spots a blind student would miss. You fix each spot where it is, and hand out one page for the whole class.

![A Word worksheet on a dark table under a lamp. Yellow domes lie on a blank, a graph and a formula, and below it stands what a screen reader says.](public/social.jpg)

All of it happens in your browser. There is no account and no upload. It was made with Claude Code: see [AI use](#ai-use).

## Try it

Open <https://handout-loud.vercel.app> and press "Try the sample". There is nothing to install.

Or watch [the film](https://youtu.be/D7WV6-6l0KA) (3 minutes). There is also [a spoken version](https://youtu.be/jvbTeVh4oBI), where a
voice says what is on the screen, for people who cannot see it.

To run it on your own computer, you need [Node 24](https://nodejs.org):

```sh
npm ci
npm run build
npm start
```

Then open <http://localhost:8788>.

## One worksheet with it

1. **Open your Word file.** Your own page appears, with domes on every spot it finds. Press a line, then the play
   button, to hear it.
2. **Let it do what is certain.** One press puts in the answer boxes, turns typed math into equations where the raised
   letters are really in the file, writes a real minus where a hyphen can be nothing else, does the same for ratios,
   analogies, and long division, puts commas into word lists, reads matching columns one after the other, and makes headings of
   lines that can be nothing else. In the sample that is 10 of 14 spots. Each kind can be played before and after, and left out.
3. **Do what only you can.** A graph needs a description, and "the red line" needs other words. It asks and you type. It never
   makes up what a picture shows.
4. **Turn the light off.** The screen goes black, the voice reads one question, and you answer it by ear. If you cannot, look
   at that question again. This tests the page. It is not what being blind is like.
5. **Hand it out.** The student's page is there to try before you save it. It is one file with real headings, math a screen
   reader can say, and a box with a name for each answer. It works offline and with the keyboard alone, and it gives the
   answers as text for Classroom or an email. There is also a copy of your Word file with the same fixes in it, but without
   the boxes.

The browser keeps up to 20 worksheets with their fixes until you forget them or it clears them. If you hand out a corrected
worksheet, its page offers to bring in what the student has already typed. An answer comes back only where the words of its
question are the same.

## What it finds

- Blanks that nobody hears, and signs that are left out, such as the minus in "8 - 3 =" and in "(new – old) ÷ old", the
  brackets in "2 × (length + width)", the colons in "puppy : dog :: kitten : ____", the bracket of long division typed as
  "6)72", the dots of "0.333...", ~ and [ ], or a row of dots to count.
- Gaps that may be a place to write or nothing, such as "c_t" or a wide space in a sentence. The teacher is asked.
- Pictures with no description, pictures that are really equations, and words about a picture that is not in the file.
- Words set apart only by space. A word bank becomes one run of words, and a matching exercise is read straight across, as if
  each word belonged to the letter beside it.
- Math typed as text, such as x² where the 2 is only a small letter.
- Lines that ask something and have no place to answer, a sheet that has none at all, and parts of the file that could not be
  read.
- Bold lines that look like headings and are none, and tables whose first row is a title.
- Directions that need sight or a pen: "the red line", "the graph on the right", "the underlined word", "circle the verb", a
  crossword. It finds many of them, not all.
- A link that says one address and opens another.
- A line such as "Answer key", because all below it goes to the student. Nothing below it gets a box.

### What one press can fix

One press is only for what is certain, because a blind student cannot see that the paper said something else.

- **Answer boxes** for each blank, each empty table cell and each open question that is found.
- **Minus signs** typed as a dash, as in "8 - 3 =". In "12 – 5 apples" the dash may mean something else, so the teacher is asked.
- **Ratios and analogies.** "12:16" under "Write each ratio" gets the real ratio sign, which looks the same and is said, and
  "puppy : dog :: kitten : ____" becomes "puppy is to dog as kitten is to ____". "8:15" and "John 3:16" stay as they are, and
  the teacher is asked about "mix the paint 2:1".
- **Long division** typed as "6)72" becomes "72 ÷ 6", unless the 6 may be the number of a question.
- **Equations** where the raised letters are in the file, as in "x² - 5x + 6 = 0" or "9.8 m/s²", and sums with brackets, as in
  "2 × (4 + 3) =". Math with a typed ^, with a / that is not part of a unit, or with a root stays with the teacher, because
  "3^x+1" can be read in two ways.
- **Word lists.** "inertia   net force   velocity" gets commas. Forms, sentences, and choices such as "a) red   b) blue" do not.
- **Matching columns.** Two columns that are only set apart by space go one under the other, the left one first, where the right
  one has the letters.
- **Headings** for a short bold line that can be nothing else, such as "Part B". Never for a name line, a caption, a date, a rule such
  as "No calculators" or a list of bold words. A question or an order such as "Read the text" is left alone too, unless it has
  capitals like a title, as in "Label the Diagram".

### The answer boxes

- **Names.** No two boxes have the same name, and the voice says the same names as the page: "Question 1, blank 1 of 2, after x
  equals", "Answer to 4. Why did the war begin?" or "Distance (m) where Time (s) is 1, table 1, row 3".
- **Choices or parts.** Lines a), b) and c) under a question share one box if they are choices, and get a box each if they are
  parts. Where the words do not show which, as in "What is the verb?" over three lines, the teacher is asked. A box that was set
  by hand stays.
- **Side by side.** Problems on one line, such as "1) x + 4 = 9    2) 2x = 10", get a box each. Press the line, and you can make
  its boxes large, so there is room to show the steps.
- **None** for titles and for directions over a list of questions, such as "II. True or false? Circle T or F."
- **No boxes here.** A table or a line that is no place to answer, such as a calendar, loses its boxes with one press and gets
  them back with another.
- **No spots left.** The end only says so when nothing is missing that it knows of: no spot, no line that asks something and has
  no box, and no part of the file that could not be read. The sheet and the start page go by the same
  list. A sheet without a single box is on it too, until you say that they only read it. What you leave as it is counts as done,
  and the end names it. Now and then a line on the list needs no box. One press says so, and "Undo" takes it back.

## How close is it to a screen reader?

Close, and not the same. On December 29, 2026, the real NVDA (2026.3.2, in Chrome) read two pages made with it, and 108 of 138
lines were the same, word for word. Nobody blind has tried it yet, and no teacher has either. If you use a screen reader, please
[open an issue](https://github.com/rushtanu14/handout-loud/issues) and say what it gets wrong.

- The rules for text follow the published defaults of NVDA, a free screen reader for Windows.
- For equations, the words were compared with the test phrases of MathCAT, which NVDA uses for math. 68 of 101 matched, not
  counting pauses and "one" for 1. On average, 91% of the words were the same. 98 more tests there, most of them for a single
  setting of MathCAT, were left out, and so were 23 phrases about crossed-out and boxed terms.
- Out of 59 equations from the tests of texmath, 55 were read from Word's format correctly. The other 4 were flagged as unsure,
  not guessed.

Both numbers are from December 2026. To count again:

```sh
git clone https://github.com/NSoiffer/MathCAT ../MathCAT
git clone https://github.com/jgm/texmath ../texmath
node core/compare.ts ../MathCAT ../texmath
```

**Asking NVDA itself.** That needs Windows, and GitHub lends a Windows machine to public projects. What NVDA said is in
[proof/nvda.json](proof/nvda.json). Tables, lines with faults, commas, quotation marks and what NVDA adds around a line, such as
"out of edit", are not counted. Of the 30 lines that were not the same:

- 13 are equations. NVDA says "is equal to" and "3 fourths" where this app says "equals" and "three fourths".
- In 9, NVDA hands a sign such as the "-" in "8 - 3" to its voice as it is, and this app leaves it out.
- In 5, NVDA has a name for a sign that this app takes for silent, such as "circled dot operator" for ⊙.
- 2 differ in a hyphen, and once NVDA says "dot" after a box.

Whoever may write to this project, or has a fork of it, can let NVDA read again:

1. On its GitHub page, open **Actions**, choose **NVDA reads along** and press **Run workflow**.
2. NVDA reads two pages in Chrome: one with school lines, signs and equations, and the finished sample. The run then offers a
   file, `nvda.json`. Put it into `proof`. If NVDA could not be heard, the run turns red and offers only its log.
3. `node proof/compare.ts` prints how many lines are the same, word for word, and shows the others side by side.

Whoever repairs a line after that should give both numbers, the one of the first run and the new one.

**Other screen readers say other things.** In [a test by Deque](https://www.deque.com/blog/dont-screen-readers-read-whats-screen-part-1-punctuation-typographic-symbols/)
from 2014, JAWS and VoiceOver said "underline" for the "_" in a file name, and NVDA said nothing. So a blank may be heard there, but
it is still no place to write. Before a page matters, listen to it with the screen reader the student uses.

## What it does not do

- It does not read PDFs, scans, photos, chemistry, charts, SmartArt or languages other than English.
- It does not describe pictures for you. Where typed math is not certain, it suggests an equation if it can, and you check it.
- It finds the questions by rules of thumb and misses some. Once the boxes are in, press a line and you can give it one
  yourself. Inside a table you cannot, so add an empty cell in Word. Only a sheet with no place to answer offers a box in its
  cells too.
- It does not change your own Word file. The copy it saves has no answer boxes: those are only on the student page. Test copies
  were read back with python-docx, macOS's own reader and docx-preview, and checked against the published rules of the format.
  None has been opened in Word itself yet, so look yours over there before you pass it on. Comments, tracked changes and hidden
  words stay in the copy. The app says so before you save it.
- It is tested in Chrome on a Mac, and the main ways also in Safari's engine and on a simulated iPhone. It has not been tested in
  Firefox, on a real phone, or with files from Google Docs.

## How it works

1. The browser opens the Word file and reads its text, lists, tables, pictures and equations. What Word hides, and words in the
   color of what is behind them, such as white on white, stay off the student page, because they may be the answers. The teacher
   sees a list of those, and of every part that could not be read.
2. Each line becomes words close to the ones NVDA passes to the voice at its default settings. Where the file has something and
   the voice has nothing, there is a spot. speech-rule-engine puts equations into words.
3. A voice that is stored on the device reads them. Online voices are never used, because they would send the worksheet to
   someone else's server.
4. Each fix changes the worksheet in memory, and the student's page is written from that.
5. The copy of the Word file gets the same fix right where the old words stand. Before it is saved it is read again, and has to
   say what the fixed worksheet says. A line where that cannot be done safely is left as it was and named.
6. The page on the screen is that copy, drawn by docx-preview after every fix, so the domes lie on the right words. In a narrow
   window, or when a file cannot be drawn, the same lines and spots come as a list.

## Put it online

**For free, as plain files.** Run `npm run build` and put `dist` on any static host, at the top of a domain, with `/worksheet`
answered by `app.html`, `/about` by `about.html`, and the headers from [vercel.json](vercel.json). That file does both on Vercel. The
headers are what stops a page from sending a worksheet anywhere. The built page carries the same rules, so they also hold on a host
that sends no headers. A test keeps all three the same. Set `PUBLIC_URL` while you build, so that link previews find the picture.
Vercel needs no setting.

**With the small server.** Any host that runs Node 24 will do. Or use the container:

```sh
docker build -t handout-loud .
docker run -p 8788:8788 handout-loud
```

The server sends the built page with strict headers and answers `/health`. It keeps nothing, so there is no database and nothing
to back up. Put it behind HTTPS, which most hosts do for you. The container has not been built on the machine this was written on.

| Setting | What it does |
| --- | --- |
| `PORT` | Uses another port. |
| `PUBLIC_URL` | The full address of your site, such as `https://handouts.example.org`. Sites that show link previews need it to find the picture. |

## Checks

| Command | What it checks |
| --- | --- |
| `npm test` | The engine, the server's headers, the voice, the words on the page, and which fixes come back with a file. |
| `npm run e2e` | Drives the Chrome that is already on your computer: from the sample to a finished student page with the keyboard alone, the light off, a saved Word file that is opened again, a corrected worksheet handed out twice, a press while the page is still loading, axe in light and dark, and nothing off the side from 320 to 1280 pixels. It fails if anything is asked of another site. It takes a few minutes. |
| `npm run typecheck` | The types. |

While you change the code, use `npm run dev`.

## The film

The demo film shows the real app, filmed one frame at a time in Chrome, so it looks the same on a slow computer. You need Google
Chrome. It writes `video/film.mp4` and the subtitles, `video/film.srt`.

```sh
npm run build
npm run film
```

`npm run film lamp light` films only those two scenes again and keeps the rest. To add your own voice, record yourself, save it as
`video/voice.m4a` and film again. `VITE_DIVISION="..."` prints the division of a contest at the start, and `VITE_ADDRESS="..."` your web
address under the call for blind testers and at the end. Both can stand in `video/.env.local`, which Git leaves out.

There can be a second film, for people who cannot see the first one. In it another voice also says what stands on the screen. On a
Mac, `npm install --no-save espeak-ng && node video/voice/make.mjs` makes that voice from `video/voice/spoken.json`. Do this when
the first film is there. From then on `npm run film` writes `video/film-spoken.mp4` too.

## Where things are

| Folder | What is in it |
| --- | --- |
| `core` | The engine: reads the file, puts it into words, finds the spots, applies the fixes, writes the student page and the copy of the Word file. [PLAN.md](PLAN.md) names every file. |
| `web` | The page. |
| `server` | A small server for the built page. |
| `video` | The demo film. |
| `scripts` | `node scripts/lamp.ts` takes the pictures of the start page: the app draws its own sample, before and after every fix, and those pages are laid on a table. Run it again when the drawn page changes. It needs Chrome and a Mac. |
| `proof` | Two pages for the real NVDA to read, what it said, and the count of the lines that are the same. |
| `public/sample.docx` | The sample worksheet, made by `node core/sample.ts`. |

## Other tools

These each do part of this, and may suit you better:

- [Word's own accessibility checker](https://support.microsoft.com/en-us/office/rules-for-the-accessibility-checker-651e08f2-0fc3-4e10-aaca-74b4a67101c1)
  first of all. It is already in Word and finds pictures with no description and tables with no header row. Its list of rules does
  not mention silent blanks or math typed as text.
- [SunoPaper](https://debi910.github.io/sunopaper/) for exam papers. It checks them for some of the same spots, blanks among them,
  and makes a timed practice exam out of them that can be taken with the lights out.
- [A11yra](https://github.com/hxrshx247-creator/A11yra) for handouts that are only read. It gives back the repaired Word file and a
  reading page.
- [ReadableSTEM](https://readablestem.com) for PDFs and scans full of equations.
- [Slide X-ray](https://github.com/NL-Hackerton/slide-xray) for PowerPoint.
- [Earshot](https://earshot-ruddy.vercel.app/) for PDF worksheets.
- [Answerable](https://devpost.com/software/answerable-3uketp) when all there is is a photo of the sheet. It makes a form with a
  named place for each answer out of a clean printed page.

## AI use

The code, the tests, the texts, the design, the pictures, the sample worksheet, the film and its music were made with Claude
Code. It made every commit that names Claude as its author, and on December 29, 2026, those were all of them. Often several
helpers worked at once, which is where the many merges come from. The testers, readers, reviewers and designers in the commit
messages were such helpers. The app itself uses no language model.

Work began on December 23, 2026. The first commit, "base", holds the draft of that first night, from before Git
was used.

## Credits

Built with [speech-rule-engine](https://github.com/zorkow/speech-rule-engine) and
[docx-preview](https://github.com/VolodymyrBaydalka/docxjs) (Apache 2.0), and [MathLive](https://github.com/arnog/mathlive),
[fflate](https://github.com/101arrowz/fflate), React, Base UI, Phosphor Icons, Tailwind CSS, Hono and Vite (MIT). The
typeface is Atkinson Hyperlegible Next by the Braille Institute (SIL Open Font License). The buttons and fields began as
[shadcn/ui](https://ui.shadcn.com) components (MIT). One test file, a page of equations from Word 16, comes unchanged from
the tests of docx-preview by Volodymyr Baydalka, with its licence next to it. The names of the signs were checked against
NVDA's own list. The formula fonts that come with MathLive are the KaTeX fonts by Design Science and Khan Academy (SIL Open Font
License). A build writes the licences of the packages it bundles to `dist/licenses.txt`, and those of the typefaces to
`dist/fonts.txt`. The film is encoded with [Mediabunny](https://mediabunny.dev) (MPL 2.0), its music is made in code, and both of
its voices are [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (GPL 3.0 or later), the open source voice that comes with
NVDA. Also used: class-variance-authority (Apache 2.0) and cn (MIT), and for the tests Playwright (Apache 2.0), axe-core (MPL
2.0) and xmldom (MIT).

The idea for the start page, one scene in two lights with one switch, came from
[Solarly](https://motionsites.ai/?prompt=lumen-roof-hero), a free design on MotionSites. None of its code, texts or pictures
is in here.

[MIT license](LICENSE).
