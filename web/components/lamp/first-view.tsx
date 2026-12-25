// What the start page shows first: a worksheet on a table, in two lights. It keeps no state, so the build can write it into the page before any script has run.
import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { Heard } from "@/components/heard";
import { PageLink, SiteHeader } from "@/components/site";
import { Button } from "@/components/ui/button";
import { endOf, HEARD } from "./line";
import places from "./scene.json";

/** Where the words stand beside the paper. lamp.css asks the same question. */
export const WIDE = "(min-width: 56.25em) and (min-aspect-ratio: 5/4)";

/** "first" is the light before any script has run. It looks like "paper", and like "loud" for people who asked for less movement. */
export type Light = "first" | "paper" | "loud";

interface Props {
  light?: Light;
  /** Changes at once, without the lamp moving. */
  still?: boolean;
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
  onOpen?: () => void;
  onSample?: () => void;
  onPlay?: () => void;
  onLight?: (light: Light) => void;
  /** What went wrong with a file. */
  notes?: ReactNode;
  /** What comes below the first view. */
  children?: ReactNode;
}

const shares = Object.fromEntries(
  Object.entries(places).flatMap(([view, points]) => (["blank", "from", "to"] as const).flatMap((point) => [[`--${view}-${point}-x`, points[point][0]], [`--${view}-${point}-y`, points[point][1]]])),
) as CSSProperties;

export function FirstView({ light = "first", still, at = -1, over, reading, tried, silent, kept, scene, onOpen, onSample, onPlay, onLight, notes, children }: Props) {
  const loud = light === "loud";
  const paper = light === "paper"; // whoever listens hears about the domes from the start, and not that the light changed by itself
  return (
    <div className="lamp" data-light={light} data-still={still || undefined} data-over={over || undefined} style={shares}>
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
                Yellow domes mark what a blind student would miss. <span>Fix them and hand out one page everyone can complete.</span>
              </p>
              <p role="status">{reading ? `Reading ${reading}` : over && "Let go to open it"}</p>
            </div>
            <div className="lamp-do">
              <Button variant="primary" disabled={!!reading} focusableWhenDisabled onClick={onOpen}>
                Open your own Word file
              </Button>
              <Button disabled={!!reading} focusableWhenDisabled onClick={onSample}>
                Try the sample{tried && " from the start"}
              </Button>
            </div>
            <noscript>
              <style>{".lamp { --loud: 1 !important } .lamp-do, .lamp-band button, .lamp-switch { display: none !important }"}</style>
              <p className="lamp-note">Handout Loud reads your worksheet inside this browser, so it needs JavaScript to be on.</p>
            </noscript>
            {notes}
          </div>

          <div
            ref={scene}
            role="img"
            aria-label={
              paper
                ? "The sample worksheet on a table in the evening. Question 3 asks for a speed, with a blank to fill in, a graph and a formula."
                : "The sample worksheet under one lamp. Yellow domes cover the blank after Speed, the graph and the formula, because a blind student would miss them."
            }
            className="lamp-scene"
          >
            <div className="lamp-table">
              <Picture light="paper" />
              <div className="lamp-lit">
                <Picture light="loud" />
              </div>
              <div className="lamp-dark">
                <div />
              </div>
              <div className="lamp-word" data-end={endOf(at)} />
            </div>
          </div>

          <div className="lamp-band">
            <button type="button" className="lamp-play" aria-label={at < 0 ? "Play this line" : "Stop"} onClick={onPlay}>
              {at < 0 ? <PlayIcon weight="fill" /> : <StopIcon weight="fill" />}
            </button>
            <div className="lamp-words">
              <p aria-hidden>
                <span>
                  Speed:
                  <span className="lamp-blank" /> m/s
                </span>
                <span>
                  <Heard pieces={HEARD} at={at} />
                </span>
              </p>
              {/* A press on the switch says it once. While the line is played only the voice speaks. */}
              <p className="sr-only" aria-live={at < 0 ? "polite" : "off"}>
                {paper ? 'On paper, this line is "Speed", a blank to fill in, and "m/s".' : 'Out loud, this line is "Speed, m slash s". Nothing is said for the blank.'}
              </p>
              <p role="status" className="lamp-silent">
                {silent && "This browser has no English voice of its own, so the words show without sound."}
              </p>
            </div>
            <div role="group" aria-label="Show the worksheet" className="lamp-switch">
              <button type="button" aria-pressed={!loud} onClick={() => onLight?.("paper")}>
                On paper
              </button>
              <button type="button" aria-pressed={loud} onClick={() => onLight?.("loud")}>
                Out loud
              </button>
            </div>
            <PageLink to="/about">What it does not do</PageLink>
          </div>
        </section>
        <div id="kept" className="lamp-more page">
          {children}
        </div>
      </main>
    </div>
  );
}

/** Both are taken from the same place, so one lies exactly on the other. The lit one waits, so the one that is seen first has the line for itself. */
const Picture = ({ light }: { light: "paper" | "loud" }) => (
  <picture>
    <source media={WIDE} srcSet={[1800, 2880, 3780].map((width) => `/lamp/wide-${light}-${width}.avif ${width}w`).join(", ")} sizes="max(108vw, (100vh - 7rem) * 2.093)" />
    <img loading={light === "loud" ? "lazy" : "eager"} srcSet={[1170, 1560].map((width) => `/lamp/tall-${light}-${width}.avif ${width}w`).join(", ")} sizes="100vw" src={`/lamp/tall-${light}-1560.avif`} alt="" decoding="sync" fetchPriority={light === "paper" ? "high" : "low"} />
  </picture>
);
