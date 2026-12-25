# Handout Loud

Hear your Word worksheet before a student does.

A teacher drops in a Word file. Handout Loud shows the page as it looks and reads it out in words that come close to what a screen reader says. Yellow domes, like the ones at the edge of a train platform, lie on the silent places it can find. The teacher fixes each spot where it is and gets one web page that every student can complete: real headings, math a screen reader can say, and a named box for each answer place it finds. The student hands the answers in as text, in Classroom or an email. There is also a copy of the Word file with the same fixes in it, for whoever works with the file itself.

All of it happens in the browser. There is no account and no upload, and the server stores nothing.

![The first screen: the worksheet line "x = blank or x = blank", and under it the words "x equals or x equals" with yellow domed paving where nothing is said.](public/social.png)

## Run it

You need Node 24 or newer.

```sh
npm ci
npm run build
npm start
```

Open http://localhost:8788 and press "Try the sample".

| Setting | What it does |
| --- | --- |
| `PORT` | Uses another port. |
| `PUBLIC_URL` | The full address of your site, such as `https://handouts.example.org`. Sites that show link previews need it to find the picture. |

While you change the code, use `npm run dev`. It refreshes the page when you save.

## Test it

| Command | What it checks |
| --- | --- |
| `npm test` | The engine, the server's headers, the voice, the words on the page, the line that the start page plays, and which fixes come back with a file. It skips one test until NVDA has read the pages in [proof](proof). |
| `npm run e2e` | Builds the page, starts the server and drives the Chrome that is already on your computer. It goes from the sample to a finished student page with the keyboard alone, saves a Word file with the fixes in it and opens that again, fails if anything is asked of another site, runs axe in light and dark, and checks that nothing runs off the side from 320 to 1280 pixels. It also fills in the student page inside a sealed frame, and hands it out again after a correction to see every answer at its own question. One to three minutes. Without Chrome it says so and checks nothing. |
| `npm run typecheck` | The types. |

## Put it online

**For free, as plain files.** The page needs no server of its own. Run `npm run build` and put `dist` on any static host,
with `/worksheet` answered by `app.html`, `/about` by `about.html`, and the headers from [vercel.json](vercel.json). That file does both on Vercel. The
headers are what stops a page from sending a worksheet anywhere. The built page carries the same rules, so they also hold on a
host that sends no headers. A test keeps all three the same.

**With the small server.** Any host that runs Node 24 will do: run the three commands above. Or use the container:

```sh
docker build -t handout-loud .
docker run -p 8788:8788 handout-loud
```

The server sends the built page with strict headers and answers `/health`. It keeps nothing, so there is no database and nothing to back up. Put it behind HTTPS, which most hosts do for you.

## How the preview works

1. The browser opens the Word file and reads its text, lists, tables, pictures and equations. Word's own equations are turned into MathML. What Word hides, and words typed in white, stay off the student page, because they may be the answers. The teacher sees a list of those, and of every part that could not be read.
2. Each line becomes words close to the ones NVDA passes to the voice at its default settings. What stands in the file and is not said, such as a blank or the sign ~, is marked. Equations are put into words by speech-rule-engine.
3. The browser reads the words with a voice that is stored on the device. Online voices are never used, because they would send the worksheet to someone else's server.
4. Each fix changes the worksheet in memory, and the finished page is written from that. Your own Word file is never changed.
5. The copy of the Word file gets the same fixes right where the old words stand, so everything else in it stays as it was. Before it is saved it is read again, and it has to say what the fixed worksheet says. A line where that cannot be done safely, such as words that Word fills in by itself, is left as it was and named on the page.
6. The page on the screen is this copy, drawn again by docx-preview after every fix. Before that, a number is written in front of every piece of text, and it is taken out again once the page is drawn. That tells where each line and each blank came to stand, so the domes lie on the right words. In a window under 900 pixels wide, or when a file cannot be drawn, the same lines and spots come as a list.

The browser keeps every worksheet you open, with its fixes, until you forget it. The start page lists them, the last one first. There is room for 20. When it is full, the start page says which one the next file will push out. A file takes the place of an earlier one with the same name only when most lines are the same and nothing you did to that one gets lost. Otherwise both stay. "Forget" removes a worksheet, its fixes and what you typed into "See it as the student".

The student hands the answers in as text to paste into Classroom or an email. That also works in a preview that blocks downloads and storage. The student page keeps what is typed in the student's browser and forgets nothing by itself, so on a shared computer it asks the student to press "Clear my answers". When the teacher hands out a corrected worksheet, an answer comes back only where the words of its question are the same. The others stand at the end of the page. Pictures go out without the details a camera stores, such as the place where a photo was taken.

### The answer boxes

The student page gets a box for each blank, each empty table cell and each open question that is found, also for lines such as "T   F   4. The war began in 1861." Titles and directions over a list of questions, such as "II. True or false? Circle T or F.", get none.

- **Names.** No two boxes have the same name, and the preview says the same ones as the page. A name starts with what a teacher would say out loud: "Question 1, blank 1 of 2, after x equals", "Answer to 4. Why did the war begin?" or "Distance (m) where Time (s) is 1, table 1, row 3".
- **Choices or parts.** Lines a), b) and c) or (1), (2) and (3) under a question, or in the cells next to it and under it, share one box if they are choices, and get a box each if they are parts. Where the words do not show which, as in "What is the verb?" over three lines, the teacher is asked. One answer can go for all the questions like it, and a box that was set by hand stays. Letters that stand in one line share one box.
- **Tables.** Word names the columns of a table by its first row. The student page says the same names where that row must hold them, and leaves a word bank or two columns to match alone.
- **Ready.** "The student page is ready" only appears when nothing is left. Until then the end of the page lists what the student would miss: spots that are not fixed, parts of the file that are not on the page, and questions and pictures without a box. A task that the rules cannot place, such as "Bonus: Use two words in one sentence.", is listed too, and now and then a line that is only a step to follow. One press says that these lines need no box, and "Undo" takes that back.

### What one press can fix

One press is only for what is certain. A blind student cannot see that the paper said something else.

- **Answer boxes** for each blank, each empty table cell and each open question that is found.
- **Equations** where the raised letters of typed math are really in the file, as in "x² - 5x + 6 = 0". Math with a typed ^ or /, or with a root, stays with the teacher, because "3^x+1" can be read in two ways.
- **Headings** for a short bold line that can be nothing else, such as "Part B". Never for a name line, an answer line, a question, an order such as "Read the text", a list of bold words, or a line that ends in a colon.

Everything else needs the teacher: pictures, colors, places on the page, jobs for a pen, joined cells, and lines that may be choices or parts. So do signs that a screen reader leaves out, such as ~ and [ ]. The line is offered with the sign in words, and where a sign has two meanings the teacher picks one.

### How close is it?

Close, and not the same. No real screen reader has been run against it, and nobody blind has tried it yet.

- The rules for text follow NVDA's published defaults.
- For equations, the words were compared with the test phrases of MathCAT, which NVDA uses for math. 68 of 101 matched exactly. On average, 91% of the words were the same.
- Out of 59 equations from the tests of texmath, 55 were read from Word's format correctly. The other 4 were flagged as unsure, not guessed.

Both numbers are from December 2026. The test files belong to those projects and are not in here. To count again, get them and run the script:

```sh
git clone https://github.com/NSoiffer/MathCAT ../MathCAT
git clone https://github.com/jgm/texmath ../texmath
node core/compare.ts ../MathCAT ../texmath
```

**Asking NVDA itself.** That needs Windows, and GitHub lends a Windows machine to public projects. The folder [proof](proof) has everything for it, but it has never run, so there is no result yet. Once the project is public:

1. On its GitHub page, open **Actions**, choose **NVDA reads along** and press **Run workflow**.
2. NVDA reads two pages in Chrome: one with school lines, signs and equations, and the finished sample. The run then offers a file, `nvda.json`. Put it into `proof`.
3. `node proof/compare.ts` prints how many lines are the same, word for word, and shows the others side by side.

Whoever repairs a line after that should give both numbers, the one of the first run and the new one. Tables and lines with faults are left out, because a browser reads those in its own way and the preview is about Word.

Other screen readers, settings and voices will say some things differently. Before a page matters, listen to it with the screen reader the student uses.

## What it does not do

- It does not read PDFs, scans, photos, chemistry, charts, SmartArt or languages other than English.
- It does not describe pictures for you. It asks, and you type. Where math is typed with ^, / or a root it suggests an equation, and you check it.
- It finds the questions by rules of thumb and misses some. Once the boxes are in, press a line or a picture and you can give it an answer box yourself. Inside a table you cannot, so add an empty cell in Word.
- It flags many directions that only work by eye, such as "the red line", "the graph on the right" or "the underlined word", and ones that need a pen, such as "circle the verb". It misses others.
- It does not change your own Word file. The copy it saves has no answer boxes: those are only on the student page. Test copies were read back with python-docx, macOS's own reader and docx-preview, and checked against the published rules of the format. None has been opened in Word itself yet, so look yours over there before you pass it on.
- It is tested in Chrome on a Mac. In Safari's engine, 27 worksheets were drawn and fixed to the last spot, there was one walk from the sample to a saved student page, and eight student pages were filled in. It has not been tested in Firefox, on a real phone, or with files from Google Docs.

## The film

The demo film shows the real app, filmed one frame at a time in Chrome, so it looks the same on a slow computer.
You need Google Chrome. It writes `video/film.mp4` and the subtitles, `video/film.srt`.

```sh
npm run build
npm run film
```

`npm run film fix student` films only those two scenes again and keeps the rest. To add your own voice, record yourself reading
`film.srt`, save it as `video/voice.m4a` and film again. `VITE_DIVISION="..."` prints a line at the start, and
`VITE_ADDRESS="..."` prints your web address at the end.

## Where things are

| Folder | What is in it |
| --- | --- |
| `core` | The engine: reads the file, puts it into words, finds the spots, applies the fixes, writes the student page and the copy of the Word file. |
| `web` | The page. |
| `server` | A small server for the built page. |
| `video` | The demo film. |
| `scripts` | `node scripts/lamp.ts` takes the pictures of the start page: the app draws its own sample, and that page is laid on a table in two lights. Run it again when the drawn page changes. It needs Chrome and a Mac. |
| `proof` | Two pages for the real NVDA to read, and the count of the lines that are the same. It has not run yet. |
| `public/sample.docx` | The sample worksheet, made by `node core/sample.ts`. |

## Credits

These each do part of this, and may suit you better:

- [Word's own accessibility checker](https://support.microsoft.com/en-us/office/rules-for-the-accessibility-checker-651e08f2-0fc3-4e10-aaca-74b4a67101c1) first of all. It is already in Word and finds pictures with no description and tables with no header row. Its list of rules does not mention silent blanks or math typed as text.
- [SunoPaper](https://debi910.github.io/sunopaper/check.html) for exam papers
- [A11yra](https://github.com/hxrshx247-creator/A11yra) for handouts that are only read: it checks six things, previews the reading order, and gives back the repaired Word file and a reading page
- [ReadableSTEM](https://readablestem.com) for PDFs and scans full of equations
- [Slide X-ray](https://github.com/NL-Hackerton/slide-xray) for PowerPoint
- [Earshot](https://earshot-ruddy.vercel.app/) for PDF worksheets

Built with [speech-rule-engine](https://github.com/zorkow/speech-rule-engine) and [docx-preview](https://github.com/VolodymyrBaydalka/docxjs) (Apache 2.0), and [MathLive](https://github.com/arnog/mathlive), [fflate](https://github.com/101arrowz/fflate), React, Base UI, Motion, Phosphor Icons, Tailwind CSS, Hono and Vite (MIT). The typeface is Atkinson Hyperlegible Next by the Braille Institute (SIL Open Font License). One test file, a page of equations from Word 16, comes from the tests of docx-preview. The film is encoded with [Mediabunny](https://mediabunny.dev), its music is made in code, and its reading voice is [eSpeak NG](https://github.com/espeak-ng/espeak-ng), the open source voice that comes with NVDA.

**AI use.** The code, the texts, the film and its music were made with Claude Code. The app itself uses no language model.

[MIT license](LICENSE).
