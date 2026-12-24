import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import { type ComponentType, lazy, Suspense, useEffect, useState } from "react";
import { Drop } from "@/components/drop";
import { Heard } from "@/components/heard";
import { KeptList } from "@/components/kept";
import { SiteHeader } from "@/components/site";
import { Button } from "@/components/ui/button";
import { answerLine, spoken } from "@/lib/line";
import { play, stop, useReadingId, useVoiceState } from "@/lib/voice";

// The examples need a download of their own. If it fails, the rest of the page still works without them.
const example = (pick: (demo: typeof import("@/components/demo")) => ComponentType) =>
  lazy(() =>
    import("@/components/demo")
      .then((demo) => demo.sample.then(() => ({ default: pick(demo) })))
      .catch(() => ({ default: () => <p className="text-lg">This example could not be loaded. Check your connection, then load this page again.</p> })),
  );
const Spots = example((demo) => demo.Spots);
const StudentPage = example((demo) => demo.StudentPage);

export function Landing() {
  return (
    <div className="overflow-x-clip">
      <title>Handout Loud: hear your Word worksheet before a student does</title>
      <SiteHeader />
      <main>
        <Hero />
        <Examples />
        <Limits />
        <Neighbours />
      </main>
      <Footer />
    </div>
  );
}

function Hero() {
  const [labelled, setLabelled] = useState(false);
  const [heard, setHeard] = useState(false);
  const reading = useReadingId() === "hero";
  const voice = useVoiceState();
  const line = answerLine(labelled);

  return (
    <section className="mx-auto max-w-7xl px-4 pt-1 pb-10 sm:px-8 sm:pt-2">
      <h1 className="text-[clamp(1.75rem,7.6vw,3rem)] leading-[1.08] font-bold tracking-[-0.015em]">Hear your Word worksheet before a student does.</h1>
      <p className="mt-3 text-lg sm:text-xl">Find the spots that go silent, fix them in place, and hand out one page every student can complete.</p>

      <div aria-hidden className="mt-6 mr-[calc(50%-50vw)] rounded-l-paper bg-card py-4 pr-4 pl-4 shadow-paper sm:pl-6">
        <p className="text-lg text-muted-foreground">
          Use the formula below to solve{" "}
          <span className="whitespace-nowrap">
            x<sup>2</sup> - 5x + 6 = 0.
          </span>
        </p>
        <div className="twin mt-1">
          <span className="contents">
            <span>x</span>
            <span>=</span>
            <span className="rule" />
            <span>or</span>
            <span>x</span>
            <span>=</span>
            <span className="rule" />
          </span>
        </div>
      </div>

      <div className="twin mt-4 px-4 font-medium sm:pl-6">
        <Heard id="hero" line={line} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 sm:pl-6">
        <Button
          variant={heard && !labelled ? "secondary" : "primary"}
          className="min-w-44"
          onClick={async () => {
            if (reading) return stop();
            if (await play("hero", spoken(line))) setHeard(true);
          }}
        >
          {reading ? <StopIcon weight="fill" /> : <PlayIcon weight="fill" />}
          {reading ? "Stop" : labelled ? "Play it again" : "Play this line"}
        </Button>
        <Button
          variant={heard && !labelled ? "primary" : "secondary"}
          onClick={() => {
            stop();
            setLabelled(!labelled);
          }}
        >
          {labelled ? "Take the labels off" : "Label the blanks"}
        </Button>
        <p className="basis-full text-lg md:basis-auto" aria-live="polite">
          {labelled ? "Now each blank is an answer box with a name." : "Yellow domes, like the ones on a train platform, mark what the student would miss."}
          {!labelled && <span className="sr-only"> They are read here as "silent".</span>}
          {voice === "none" && (heard || reading) && " This browser has no English voice of its own, so the words show without sound."}
        </p>
      </div>

      <div className="mt-7">
        <Drop />
        <KeptList />
      </div>
    </section>
  );
}

/** The checks and the student page. Their examples come a moment after the first screen, and at once for someone who scrolls. They need the part that also reads a worksheet, so that is ready too. */
function Examples() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const now = () => setShow(true);
    const soon = setTimeout(now, 1500);
    addEventListener("scroll", now, { once: true, passive: true });
    return () => {
      clearTimeout(soon);
      removeEventListener("scroll", now);
    };
  }, []);
  const spotsRoom = <p className="h-[110rem] text-lg text-muted-foreground lg:h-[82rem]">The examples are loading.</p>;
  const pageRoom = <p className="h-[42rem] text-lg text-muted-foreground">The student page is loading.</p>;
  return (
    <>
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20">
        <h2 className="text-3xl font-bold tracking-[-0.01em] sm:text-4xl">What goes silent</h2>
        <p className="mt-3 mb-6 max-w-[60ch] text-lg">Five more spots from the same worksheet. On paper they look fine.</p>
        <Suspense fallback={spotsRoom}>{show ? <Spots /> : spotsRoom}</Suspense>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
        <div>
          <h2 className="text-3xl font-bold tracking-[-0.01em] sm:text-4xl">What the student gets</h2>
          <p className="mt-4 text-lg">One web page in one file. It has real headings to jump between, math a screen reader can say, and a named box for each blank, empty table cell and open question it finds. You can add a box to any other line.</p>
          <p className="mt-4 text-lg">The answers stay in the browser while the student types. One button saves a copy with the answers in it, to hand in. None of it needs the internet.</p>
          <p className="mt-4 text-lg">
            This one is live, made from the sample. Try it with the Tab key, or{" "}
            <a href="#limits" className="rounded-paper font-semibold underline underline-offset-4 pointer-coarse:py-2.5">
              skip past it
            </a>
            .
          </p>
        </div>
        <Suspense fallback={pageRoom}>{show ? <StudentPage /> : pageRoom}</Suspense>
      </section>
    </>
  );
}

const LIMITS = [
  ["It is a close preview, not a screen reader.", "The words come close to NVDA at its default settings. It has not been checked against a real screen reader yet, and nobody blind has tried it yet."],
  ["It does not write for you.", "You type each description, and each equation that is only a picture, because you know what the question needs. For math typed as text it suggests the equation, and you check it."],
  ["It flags many directions that need sight or a pen, not all of them.", "Read each line once with your eyes off the page."],
  ["It opens Word files ending in .docx, in English.", "It does not read PDFs, scans or photos, and it does not read chemistry, charts or SmartArt."],
  ["It does not change your own Word file.", "You get a web page for the student and, if you want it, a copy of the Word file with your fixes in it. The answer boxes are only on the web page. No such copy has been opened in Word itself yet, so look yours over there first."],
];

function Limits() {
  return (
    <section id="limits" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20">
      <h2 className="text-3xl font-bold tracking-[-0.01em] sm:text-4xl">What it does not do</h2>
      <ul className="mt-8 gap-14 text-lg md:columns-2">
        {LIMITS.map(([limit, more]) => (
          <li key={limit} className="mb-7 break-inside-avoid">
            <strong className="block text-xl font-bold">{limit}</strong>
            {more}
          </li>
        ))}
      </ul>
    </section>
  );
}

const NEIGHBOURS = [
  ["Word's own checker", "https://support.microsoft.com/en-us/office/rules-for-the-accessibility-checker-651e08f2-0fc3-4e10-aaca-74b4a67101c1", "Start there. It is already in Word, and it finds pictures with no description and tables with no header row. Its list of rules does not mention silent blanks or math typed as text, and you do not hear the page."],
  ["SunoPaper", "https://debi910.github.io/sunopaper/check.html", "Better for exams. It turns a question paper into a practice exam that can read itself aloud."],
  ["A11yra", "https://github.com/hxrshx247-creator/A11yra", "Better for handouts that are only read. It checks headings, pictures, tables and links, repairs the Word file, and makes a page with settings for low vision and dyslexia."],
  ["ReadableSTEM", "https://readablestem.com", "Better for PDFs and scans full of equations. It turns them into accessible pages."],
  ["Slide X-ray", "https://github.com/NL-Hackerton/slide-xray", "Better for PowerPoint. It plays each slide, helps you fix it and saves a new .pptx."],
  ["Earshot", "https://earshot-ruddy.vercel.app/", "Better for PDF worksheets as they are. It draws the reading path and counts the key presses to each question."],
];

function Neighbours() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20">
      <h2 className="text-3xl font-bold tracking-[-0.01em] sm:text-4xl">Other tools that may suit you better</h2>
      <ul className="mt-8 grid gap-5 text-lg">
        {NEIGHBOURS.map(([name, link, better]) => (
          <li key={name} className="md:grid md:grid-cols-[11rem_1fr]">
            <a href={link} className="text-xl font-bold underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
              {name}
            </a>{" "}
            <span className="block">{better}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t-2 border-border">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8">
        <p className="max-w-[65ch] text-lg">Handout Loud is free. There is no account and no upload: the worksheet is read inside this browser and stays on this device.</p>
        <p className="mt-4 max-w-[75ch] text-muted-foreground">
          The words for equations come from speech-rule-engine and the picture of the page from docx-preview (both Apache 2.0). It also uses MathLive, React, Base UI, Motion, Phosphor Icons, Tailwind CSS, Hono and fflate (all MIT). The
          typeface is Atkinson Hyperlegible Next, drawn by the Braille Institute for low-vision readers (SIL Open Font License).
        </p>
      </div>
    </footer>
  );
}
