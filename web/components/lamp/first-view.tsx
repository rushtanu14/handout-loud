// What the start page shows first: a worksheet on a table, in three lights. It keeps no state, so the build can write it into the
// page before any script has run.
import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import type { CSSProperties, MouseEvent, ReactNode, Ref } from "react";
import { Heard } from "@/components/heard";
import { PageLink, SiteHeader } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { endOf, SAYS } from "./line";
import places from "./scene.json";

/** Where the words stand beside the paper. lamp.css asks the same question. */
export const WIDE = "(min-width: 56.25em) and (min-height: 30em) and (min-aspect-ratio: 5/4)";

/** The three lights in words: on the switch, for whoever hears the page, and over the line. */
const LIGHTS = {
  paper: {
    name: "On paper",
    scene:
      "The sample worksheet on a table in the evening. Question 3 asks for a speed, with a blank to fill in, a graph and a formula.",
    line: 'On paper, this line is "Speed", a blank to fill in, and "m/s".',
    label: "What the paper says",
  },
  loud: {
    name: "Out loud",
    scene:
      "The sample worksheet under one lamp. Yellow domes cover the blank after Speed, the graph and the formula, because a blind student would miss them.",
    line: 'Out loud, this line is "Speed, m slash s". Nothing is said for the blank.',
    label: "What a blind student would hear",
  },
  fixed: {
    name: "Fixed",
    scene: "The sample worksheet once it is fixed, in even light. The domes are gone, and a box to type in stands after Speed.",
    line: 'Fixed, this line is "Speed, Question 3, after Speed, edit, m slash s". The blank is a box with a name now.',
    label: "What the student hears now",
  },
};
/**
 * "first" is the light before any script has run. It looks like "paper", and like "loud" for people who asked for less movement.
 */
export type Light = keyof typeof LIGHTS | "first";

interface Props {
  light?: Light;
  /** The light before this one. */
  from?: Light;
  /** Changes at once, without the lamp moving. */
  still?: boolean;
  /** The picture of the fixed page: asked for, or there. */
  third?: "asked" | "there";
  /** The letter of the line that the voice has reached, or -1. */
  at?: number;
  /** A file is held over the page. */
  over?: boolean;
  /** The name of the worksheet that is being read. */
  reading?: string;
  /** The sample would lose something when it starts over. */
  tried?: boolean;
  /** The words ran along without a sound. */
  silent?: boolean;
  /** Worksheets to go on with wait below the first view, where nobody would look for them. */
  kept?: boolean;
  scene?: Ref<HTMLDivElement>;
  /** Without this one the script is still loading. */
  onSample?: (event: MouseEvent) => void;
  onFile?: (field: HTMLInputElement) => void;
  /** A press on the sheet itself. The button for the sample does the same, so nobody has to find this one. */
  onSheet?: (event: MouseEvent) => void;
  onPlay?: () => void;
  onLight?: (light: Light) => void;
  onThird?: () => void;
  /** What went wrong with a file. */
  notes?: ReactNode;
  /** What comes below the first view. */
  children?: ReactNode;
}

const shares = Object.fromEntries(
  (["wide", "tall"] as const).flatMap((view) => [
    ...(["blank", "from", "to"] as const).flatMap((point) => [
      [`--${view}-${point}-x`, places[view][point][0]],
      [`--${view}-${point}-y`, places[view][point][1]],
    ]),
    [`--${view}-sheet`, places[view].sheet.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(", ")],
  ]),
) as CSSProperties;

export function FirstView({
  light = "first",
  from,
  still,
  third,
  at = -1,
  over,
  reading,
  tried,
  silent,
  kept,
  scene,
  onSample,
  onFile,
  onSheet,
  onPlay,
  onLight,
  onThird,
  notes,
  children,
}: Props) {
  const says = LIGHTS[light === "first" ? "loud" : light]; // whoever listens hears about the domes from the start, and not that the light changed by itself
  const fixed = light === "fixed";
  return (
    <div
      id={onSample ? undefined : "sample"}
      className="lamp"
      data-light={light}
      data-from={from}
      data-still={still || undefined}
      data-over={over || undefined}
      style={shares}
    >
      <SiteHeader>
        {kept && (
          <a href="#kept" className="inline-flex min-h-11 items-center underline underline-offset-4">
            Your worksheets
          </a>
        )}
      </SiteHeader>
      <main>
        <section className="lamp-view">
          <div className="lamp-say">
            <h1>Hear your Word worksheet before a student does.</h1>
            <div className="lamp-line" data-busy={!!reading || over || undefined}>
              <p>
                Yellow domes, like those on a train platform, mark spots a blind student would miss.{" "}
                <span>Fix them and hand out one page for the whole class.</span>
              </p>
              <p role="status">
                {reading
                  ? `Reading ${reading}`
                  : over
                    ? "Let go to open it"
                    : !onSample && <span className="lamp-early">Reading the sample</span>}
              </p>
            </div>
            <div className="lamp-do">
              {/* A real field and a real link, so a press counts while the script is still loading. lamp.tsx goes on with it. */}
              <label data-disabled={reading ? "" : undefined} className={buttonVariants({ variant: "primary" })}>
                Open your own Word file
                <input
                  type="file"
                  accept=".docx"
                  aria-disabled={!!reading}
                  onClick={(event) => reading && event.preventDefault()}
                  onChange={(event) => onFile?.(event.target)}
                />
              </label>
              <Button
                nativeButton={false}
                render={<a href="#sample" />}
                disabled={!!reading}
                focusableWhenDisabled
                onClick={onSample}
              >
                Try the sample{tried && " from the start"}
              </Button>
            </div>
            <p className="lamp-quiet">
              Free, no account. Your file stays in this browser. <PageLink to="/about">Limits and privacy</PageLink>
            </p>
            <noscript>
              <style>
                {".lamp { --loud: 1 !important } .lamp-do, .lamp-band button, .lamp-switch { display: none !important }"}
              </style>
              <p className="lamp-note">Handout Loud reads your worksheet inside this browser, so it needs JavaScript to be on.</p>
            </noscript>
            <div className="lamp-notes">{notes}</div>
          </div>

          <div ref={scene} role="img" aria-label={says.scene} className="lamp-scene">
            <div className="lamp-table">
              <Picture light="paper" />
              <div className="lamp-lit">
                <Picture light="loud" />
              </div>
              <div className="lamp-dark">
                <div />
              </div>
              {third && (
                <div className="lamp-fixed" data-there={third === "there" || undefined}>
                  <Picture light="fixed" onLoad={onThird} />
                </div>
              )}
              <div className="lamp-word" data-end={endOf(at, SAYS[fixed ? "fixed" : "loud"])} />
              <div className="lamp-sheet" onClick={onSheet} />
            </div>
          </div>

          <div className="lamp-band">
            <button type="button" className="lamp-play" aria-label={at < 0 ? "Play this line" : "Stop"} onClick={onPlay}>
              <span>{at < 0 ? <PlayIcon weight="fill" /> : <StopIcon weight="fill" />}</span>
              {at < 0 ? "Play" : "Stop"}
            </button>
            <div className="lamp-words">
              <p role="status" className="lamp-silent">
                {silent && "This browser has no English voice of its own, so the words show without sound."}
              </p>
              <div aria-hidden className="lamp-says">
                <p>
                  <span className="lamp-label">{LIGHTS.paper.label}</span>
                  Speed:
                  <span className="lamp-blank" /> m/s
                </p>
                <p>
                  <span className="lamp-label">{LIGHTS.loud.label}</span>
                  <Heard pieces={SAYS.loud} at={fixed ? -1 : at} />
                </p>
                <p>
                  <span className="lamp-label">{LIGHTS.fixed.label}</span>
                  <Heard pieces={SAYS.fixed} at={fixed ? at : -1} />
                </p>
              </div>
              {/* A press on the switch says it once. While the line is played only the voice speaks. */}
              <p className="sr-only" aria-live={at < 0 ? "polite" : "off"}>
                {says.line}
              </p>
            </div>
            <div role="group" aria-label="Show the worksheet" className="lamp-switch">
              {(["paper", "loud", "fixed"] as const).map((one) => (
                <button
                  key={one}
                  type="button"
                  aria-pressed={one === (light === "first" ? "paper" : light)}
                  onClick={() => onLight?.(one)}
                >
                  {LIGHTS[one].name}
                </button>
              ))}
            </div>
          </div>
        </section>
        <div id="kept" className="lamp-more page">
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * All are taken from the same place, so one lies exactly on the other. The lit one waits, so the one that is seen first has the
 * line for itself.
 */
const Picture = ({ light, onLoad }: { light: Exclude<Light, "first">; onLoad?: () => void }) => (
  <picture>
    <source
      media={WIDE}
      srcSet={[1800, 2880, 3780].map((width) => `/lamp/wide-${light}-${width}.avif ${width}w`).join(", ")}
      sizes="max(108vw, (100vh - 7rem) * 2.093)"
    />
    <img
      loading={light === "loud" ? "lazy" : "eager"}
      srcSet={[1170, 1560].map((width) => `/lamp/tall-${light}-${width}.avif ${width}w`).join(", ")}
      sizes="100vw"
      src={`/lamp/tall-${light}-1560.avif`}
      alt=""
      decoding="sync"
      fetchPriority={light === "paper" ? "high" : "low"}
      onLoad={onLoad}
    />
  </picture>
);
