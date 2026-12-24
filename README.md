# Handout Loud

Hear your Word worksheet before a student does.

A teacher drops in a Word file. Handout Loud shows the page as it looks, next to words that come close to what a screen reader says. It reads them out and marks the silent places it can find. The teacher fixes each spot where it is and gets one web page that every student can complete: real headings, math a screen reader can say, and a named box for each answer place it finds.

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
| `npm test` | The engine, the server's headers, the voice and the words on the page. |
| `npm run e2e` | Builds the page, starts the server and drives the Chrome that is already on your computer. It goes from the sample to a finished student page with the keyboard alone, fails if anything is asked of another site, runs axe in light and dark, and checks that nothing runs off the side from 320 to 1280 pixels. About 20 seconds. Without Chrome it says so and checks nothing. |
| `npm run typecheck` | The types. |

## Put it online

**For free, as plain files.** The page needs no server of its own. Run `npm run build` and put `dist` on any static host,
with `/worksheet` answered by `index.html` and the headers from [vercel.json](vercel.json). That file does both on Vercel. The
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
2. Each line becomes words close to the ones NVDA passes to the voice at its default settings. Equations are put into words by speech-rule-engine.
3. The browser reads the words with a voice that is stored on the device. Online voices are never used, because they would send the worksheet to someone else's server.
4. Each fix changes the worksheet in memory, and the finished page is written from that. The Word file is never changed.

The browser keeps the worksheet you opened last, with its fixes. They are still there after a refresh, and the start page offers the way back. Opening another file replaces them, and "Forget this worksheet" removes them.

The student page keeps typed answers in the student's browser only until they are saved into the file to hand in. Answers that were never saved stay there, so on a shared computer the page asks the student to press "Clear my answers". Pictures go out without the details a camera stores, such as the place where a photo was taken.

### The answer boxes

The student page gets a box for each blank, each empty table cell and each open question that is found, also for lines such as "T   F   4. The war began in 1861." Titles and directions such as "II. True or false? Circle T or F." get none.

- **Names.** No two boxes have the same name, and the preview says the same ones as the page. A name starts with what a teacher would say out loud: "Question 1, blank 1 of 2, after x equals", "Answer to 4. Why did the war begin?" or "Distance (m) where Time (s) is 1, table 1, row 3".
- **Choices or parts.** Lines a), b) and c) or (1), (2) and (3) under a question, or in the cells next to it and under it, share one box if they are choices, and get a box each if they are parts. Where the words do not show which, the teacher is asked. One answer can go for all the questions like it.
- **Ready.** "The student page is ready" only appears when nothing is left. Until then the end of the page lists what the student would miss: spots that are not fixed, parts of the file that are not on the page, and questions and pictures without a box.

### How close is it?

Close, and not the same. No real screen reader has been run against it, and nobody blind has tried it yet.

- The rules for text follow NVDA's published defaults.
- For equations, the words were compared with the test phrases of MathCAT, which NVDA uses for math. 67 of 101 matched exactly. On average, 91% of the words were the same.
- Out of 59 equations from another project's tests, 55 were read from Word's format correctly. The other 4 were flagged as unsure, not guessed.

Both comparisons were made once, in December 2026, with test files that belong to those projects and are not in here.

Other screen readers, settings and voices will say some things differently. Before a page matters, listen to it with the screen reader the student uses.

## What it does not do

- It does not read PDFs, scans, photos, chemistry, charts, SmartArt or languages other than English.
- It does not describe pictures for you. It asks, and you type. Where math is typed as plain text it suggests an equation, and you check it.
- It finds the questions by rules of thumb and misses some. In the After view you can give a line or a picture an answer box yourself. Inside a table you cannot, so add an empty cell in Word.
- It flags some directions that only work by eye, such as "the red line", "the graph on the right" or "the underlined word". It misses others.
- It does not change your Word file or save one.
- It is tested in Chrome on a Mac. One walk from the sample to a saved student page was also done in Safari's engine. It has not been tested in Firefox, on a real phone, or with files from Google Docs.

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
| `core` | The engine: reads the file, puts it into words, finds the spots, applies the fixes, writes the student page. |
| `web` | The page. |
| `server` | A small server for the built page. |
| `video` | The demo film. |
| `public/sample.docx` | The sample worksheet, made by `node core/sample.ts`. |

## Credits

These projects each do part of this, and may suit you better:

- [SunoPaper](https://debi910.github.io/sunopaper/check.html) for exam papers
- [A11yra](https://github.com/hxrshx247-creator/A11yra) for repairing the Word file itself
- [ReadableSTEM](https://readablestem.com) for PDFs and scans full of equations
- [Slide X-ray](https://github.com/NL-Hackerton/slide-xray) for PowerPoint
- [Earshot](https://earshot-ruddy.vercel.app/) for PDF worksheets

Built with [speech-rule-engine](https://github.com/zorkow/speech-rule-engine) and [docx-preview](https://github.com/VolodymyrBaydalka/docxjs) (Apache 2.0), and [MathLive](https://github.com/arnog/mathlive), [fflate](https://github.com/101arrowz/fflate), React, Base UI, Motion, Phosphor Icons, Tailwind CSS, Hono and Vite (MIT). The typeface is Atkinson Hyperlegible Next by the Braille Institute (SIL Open Font License). One test file, a page of equations from Word 16, comes from the tests of docx-preview. The film is encoded with [Mediabunny](https://mediabunny.dev), its music is made in code, and its reading voice is [eSpeak NG](https://github.com/espeak-ng/espeak-ng), the open source voice that comes with NVDA.

**AI use.** The code, the texts, the film and its music were made with Claude Code. The app itself uses no language model.

[MIT licence](LICENSE).
