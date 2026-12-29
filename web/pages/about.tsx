// What the start page has no room for. It reads nothing from the browser, so the build can write it into the page.
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site";

const LIMITS: [string, ReactNode][] = [
  [
    "It is a close preview, not a screen reader.",
    <>
      The words come close to NVDA at its default settings. When the real NVDA read two test pages in Chrome, 108 of 138 lines
      were the same, word for word. Tables, lines with open spots, commas, quotation marks and what NVDA adds around a line, such
      as "out of edit", were not counted. Nobody blind has tried it yet, and no teacher has either. Other screen readers differ.
      JAWS, for one, may say the underscores of a blank, but that still gives the student no place to write. If you use a screen
      reader, please{" "}
      <a href="https://github.com/rushtanu14/handout-loud/issues" className="underline underline-offset-4">
        say on GitHub what it gets wrong
      </a>
      .
    </>,
  ],
  [
    "It does not write for you.",
    "You type each description, and each equation that is only a picture, because you know what the question needs. Where math typed as text is not certain, it suggests an equation if it can, and you check it.",
  ],
  ["It flags many directions that need sight or a pen, not all of them.", "Read each line once with your eyes off the page."],
  [
    "It opens Word files ending in .docx, in English.",
    "It does not read PDFs, scans or photos, and it does not read chemistry, charts or SmartArt.",
  ],
  [
    "It does not change your own Word file.",
    "You get a web page for the student and, if you want it, a copy of the Word file with your fixes in it. The answer boxes are only on the web page. No such copy has been opened in Word itself yet, so look yours over there first.",
  ],
];

const NEIGHBOURS = [
  [
    "Word's own checker",
    "https://support.microsoft.com/en-us/office/rules-for-the-accessibility-checker-651e08f2-0fc3-4e10-aaca-74b4a67101c1",
    "Start there. It is already in Word, and it finds pictures with no description and tables with no header row. Its list of rules does not mention silent blanks or math typed as text, and you do not hear the page.",
  ],
  [
    "SunoPaper",
    "https://debi910.github.io/sunopaper/",
    "Better for exams. It checks a question paper for some of the same spots, blanks among them, and turns it into a timed practice exam that can be taken with the lights out.",
  ],
  [
    "A11yra",
    "https://github.com/hxrshx247-creator/A11yra",
    "Better for handouts that are only read. It checks headings, pictures, tables and links, repairs the Word file, and makes a page with settings for low vision and dyslexia.",
  ],
  [
    "ReadableSTEM",
    "https://readablestem.com",
    "Better for PDFs and scans full of equations. It turns them into accessible pages.",
  ],
  [
    "Slide X-ray",
    "https://github.com/NL-Hackerton/slide-xray",
    "Better for PowerPoint. It plays each slide, helps you fix it and saves a new .pptx.",
  ],
  [
    "Earshot",
    "https://earshot-ruddy.vercel.app/",
    "Better for PDF worksheets as they are. It draws the reading path and counts the key presses to each question.",
  ],
  [
    "Answerable",
    "https://devpost.com/software/answerable-3uketp",
    "Better when all you have is a photo of the sheet. It turns a clean printed page into a form with a named place for each answer.",
  ],
];

export function About() {
  return (
    <>
      <title>Limits and privacy, Handout Loud</title>
      <SiteHeader />
      <main>
        <section className="page pt-10 pb-14 sm:pt-14 sm:pb-20">
          <h1 className="text-4xl font-bold tracking-[-0.02em] sm:text-5xl">Limits and privacy</h1>
          <p className="mt-5 max-w-[60ch] text-xl">
            Handout Loud is free. There is no account and no upload: the worksheet is read inside this browser and stays on this
            device. On a computer you share, forget it on the start page when you are done.
          </p>
          <h2 className="mt-12 text-3xl font-bold tracking-[-0.01em] sm:text-4xl">What it does not do</h2>
          <ul className="mt-8 gap-14 text-lg md:columns-2">
            {LIMITS.map(([limit, more]) => (
              <li key={limit} className="mb-7 break-inside-avoid">
                <strong className="block text-xl font-bold">{limit}</strong>
                {more}
              </li>
            ))}
          </ul>
        </section>
        <section className="page pb-14 sm:pb-20">
          <h2 className="text-3xl font-bold tracking-[-0.01em] sm:text-4xl">Other tools that may suit you better</h2>
          <ul className="mt-8 grid gap-5 text-lg">
            {NEIGHBOURS.map(([name, link, better]) => (
              <li key={name} className="md:grid md:grid-cols-[11rem_1fr]">
                <a
                  href={link}
                  className="text-xl font-bold underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                >
                  {name}
                </a>{" "}
                <span className="block">{better}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="border-t-2 border-border">
        <div className="page py-10">
          <p className="max-w-[75ch] text-muted-foreground">
            The words for equations come from speech-rule-engine and the picture of the page from docx-preview (both Apache 2.0).
            It also uses MathLive, React, Base UI, Phosphor Icons, Tailwind CSS, Hono and fflate (all MIT). The typeface is
            Atkinson Hyperlegible Next, drawn by the Braille Institute for low-vision readers (SIL Open Font License).
          </p>
        </div>
      </footer>
    </>
  );
}
