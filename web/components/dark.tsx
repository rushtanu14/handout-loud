// "Lights off": the teacher does a question by ear. The screen is black, and on it are only the words being said and the box to answer in.
import { type ComponentProps, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Box, Boxes } from "../../core/boxes.ts";
import { sayBox } from "../../core/listen.ts";
import type { Block } from "../../core/types.ts";
import { spoken } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { play, stop, useReadingAt, useVoiceState } from "@/lib/voice";
import { boxesIn, echo, nextBox, nextLine, type Place, questionsOf, stopsOf } from "@/lib/walk";

/** Said and shown before anything else. On a phone the first words have to come with the press itself, or the voice stays silent. */
const DOOR = "This tests your page. It is not what being blind is like.";
const heardAt = ({ stop, box }: Place) => (box ? sayBox(box) : spoken(stop.pieces).trim());

interface Props {
  blocks: Block[];
  boxes: Boxes;
  /** The line to start at. */
  start: number;
  /** The light is on again. What was typed is handed over, and kept nowhere. */
  onLight: (typed: ReadonlyMap<Box, string>) => void;
}

export function Dark({ blocks, boxes, start, onLight }: Props) {
  const [stops, lastBoxes] = useMemo(() => [stopsOf(blocks, boxes), new Set(questionsOf(blocks, boxes).map((question) => question.boxes.at(-1)))], []);
  const first: Place = { stop: stops.find(({ line }) => line >= start)! };
  const [touch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [fades] = useState(() => !byKeyboard());
  const voice = useVoiceState();
  /** The teacher turned the voice off, because it is late, or because a screen reader is talking as well. */
  const [mute, setMute] = useState(false);
  /** Nowhere yet, as long as the first sentence is said. */
  const [place, setPlace] = useState<Place>();
  const [typed, setTyped] = useState<ReadonlyMap<Box, string>>(new Map());
  const dialog = useRef<HTMLDialogElement>(null);
  const keys = useRef<HTMLDivElement>(null);

  const box = place?.box;
  const words = place ? heardAt(place) : DOOR;
  const at = useReadingAt(words);

  /** Reads on from here, line by line, until there is something to answer. */
  async function go(to: Place, silent = mute) {
    setPlace(to);
    if (silent) return;
    const text = heardAt(to);
    const done = await play(text, to.box ? `${text}, ${typed.get(to.box) ?? ""}` : text);
    if (!done || to.box) return;
    const [box] = boxesIn(to.stop);
    if (box) setPlace({ ...to, box }); // its name was heard with the line
    else if (to.stop !== stops.at(-1)) void go(nextLine(stops, to, 1));
  }
  const line = (step: 1 | -1) => void go(place ? nextLine(stops, place, step) : first);
  const light = () => dialog.current!.close();

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
    keys.current!.focus();
    void play(DOOR, DOOR).then((done) => void (done && go(first)));
    // An iPhone lays its keyboard over the page, and only this tells how much is left to see.
    const view = visualViewport!;
    const fit = () => view.scale === 1 && Object.assign(dialog.current!.style, { height: `${view.height}px`, top: `${view.offsetTop}px` });
    for (const type of ["resize", "scroll"]) view.addEventListener(type, fit);
    return () => {
      stop();
      for (const type of ["resize", "scroll"]) view.removeEventListener(type, fit);
    };
  }, []);
  // The box that had the focus may be gone, and the keys still have to arrive.
  useEffect(() => {
    if (!dialog.current!.contains(document.activeElement)) keys.current!.focus();
  }, [place]);

  function press(event: KeyboardEvent) {
    const { key, target, shiftKey, altKey, ctrlKey, metaKey, nativeEvent } = event;
    if (altKey || ctrlKey || metaKey || nativeEvent.isComposing) return;
    const button = target instanceof HTMLButtonElement;
    const long = target instanceof HTMLTextAreaElement && target; // there the arrows go through the answer first
    if (key === "ArrowUp" ? long && long.selectionStart > 0 : long && long.selectionEnd < long.value.length) return;
    if (key === "ArrowDown" || key === "ArrowUp") {
      keys.current!.focus();
      line(key === "ArrowDown" ? 1 : -1);
    } else if (key === "Tab" && place && !button) {
      const next = nextBox(stops, place, shiftKey ? -1 : 1);
      if (!next) return; // on to the buttons
      void go(next);
    } else if (key === "Enter" && !button && !long) {
      const next = box ? !lastBoxes.has(box) && nextBox(stops, place!, 1) : place ? nextLine(stops, place, 1) : first;
      if (next) void go(next);
      else light();
    } else if (key === " " && !button && !box) {
      if (at < 0) void go(place ?? first);
      else stop();
    } else return;
    event.preventDefault();
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Lights off"
      aria-describedby="dark-how"
      onClose={() => onLight(new Map([...typed].filter(([, answer]) => answer.trim())))}
      className={`top-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[#000] text-band-foreground scheme-dark forced-color-adjust-none backdrop:bg-[#000] [@media(min-height:20rem)]:scroll-pb-44 ${fades ? "appear backdrop:animate-[appear_220ms]" : ""}`}
    >
      {/* An application: a screen reader hands every key to it. */}
      <div ref={keys} role="application" aria-label="Lights off" tabIndex={-1} onKeyDown={press} className="flex min-h-full flex-col px-5 pt-4 sm:px-22 sm:pt-8">
        <p id="dark-how" className="sr-only">
          {DOOR} A voice reads the page. Down and Up change the line, Tab goes to the next box, and Escape turns the light on. Is your screen reader talking too? Press Tab now, then Enter, and only yours will talk.
        </p>
        {voice !== "none" && (
          <button
            type="button"
            className="min-h-11 self-end text-band-muted underline underline-offset-4 sm:text-lg"
            onClick={() => {
              stop();
              setMute(!mute);
              if (mute) void go(place ?? first, false);
            }}
          >
            {mute ? "Turn the voice on" : "Turn the voice off"}
          </button>
        )}
        <div className={`flex-1 pt-[4vh] pb-6 leading-[1.2] sm:pt-[12vh] ${words.length > 200 ? "text-[clamp(1.375rem,min(3vw,5vh),2.375rem)]" : "text-[clamp(1.75rem,min(4.7vw,7.5vh),3.75rem)]"}`}>
          <p aria-hidden className={`font-medium text-pretty wrap-break-word ${place ? "" : "opacity-70"}`}>
            <Words text={words} at={at} />
          </p>
          {box && (
            <Field
              key={box.name}
              box={box}
              value={typed.get(box) ?? ""}
              hint={touch ? "Tap to answer" : undefined}
              onType={(value) => {
                if (!mute) void play("a key", echo(typed.get(box) ?? "", value));
                setTyped(new Map(typed).set(box, value));
              }}
            />
          )}
          {/* When our voice is off, a screen reader finds the words here. A box it names by itself. */}
          <p aria-live="polite" className="sr-only">
            {(mute || voice === "none") && !box && words}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-[#000] pt-3 pb-5 sm:pb-11 [@media(min-height:20rem)]:sticky [@media(min-height:20rem)]:bottom-0">
          <div className="flex w-full gap-2 pointer-fine:w-auto">
            {touch && (
              <>
                <Key onClick={() => line(-1)}>Line before</Key>
                <Key onClick={() => line(1)}>Next line</Key>
              </>
            )}
            <Key onClick={light}>Lights on</Key>
          </div>
          <p className="text-lg text-band-muted">
            {voice === "none" && "This browser has no English voice of its own, so the words show without sound. "}
            {!touch && (!box ? "Down and Up change the line. Tab goes to the next box." : box.rows ? "Type your answer. Escape turns the light on." : `Type your answer. Enter ${lastBoxes.has(box) ? "turns the light on" : "goes to the next box"}.`)}
          </p>
        </div>
      </div>
    </dialog>
  );
}

/** The words come out of the dark one by one, as they are said. */
function Words({ text, at }: { text: string; at: number }) {
  const end = at < 0 ? text.length : at + /^\s*\S*/.exec(text.slice(at))![0].length;
  const last = useRef<HTMLSpanElement>(null);
  useEffect(() => void last.current!.scrollIntoView({ block: "nearest" }), [text, end]);
  return (
    <>
      {text.slice(0, end)}
      <span ref={last} />
      <span className="opacity-0">{text.slice(end)}</span>
    </>
  );
}

function Field({ box: { name, rows }, value, hint, onType }: { box: Box; value: string; hint?: string; onType: (value: string) => void }) {
  const Kind = rows ? "textarea" : "input";
  return (
    <Kind
      autoFocus
      aria-label={name}
      value={value}
      onChange={({ target }) => onType(target.value)}
      placeholder={hint}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      className="mt-5 block max-w-full min-w-[2em] resize-none border-b-4 border-to-come pb-1.5 font-bold caret-[#fff] outline-none field-sizing-content [caret-shape:block] placeholder:font-medium placeholder:text-band-muted focus:border-[#fff] focus-visible:shadow-none"
    />
  );
}

function Key(props: ComponentProps<"button">) {
  return <button type="button" className="min-h-14 rounded-control bg-band-foreground px-5 text-lg font-bold text-ink hover:bg-band-muted pointer-coarse:min-h-18 pointer-coarse:flex-1 pointer-coarse:px-1" {...props} />;
}
