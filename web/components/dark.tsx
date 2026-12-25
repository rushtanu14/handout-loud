// "Lights off": the teacher does a question by ear. The screen is black, and on it are only the words being said and the box to
// answer in.
import { type ComponentProps, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Box, Boxes } from "../../core/boxes.ts";
import { sayBox } from "../../core/listen.ts";
import type { Block } from "../../core/types.ts";
import { spoken } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { play, stop, useReadingAt, useVoiceState } from "@/lib/voice";
import { echo, lineBefore, nextBox, type Place, questionsOf, readOn, stopsOf, type Typed } from "@/lib/walk";

/**
 * Said and shown before anything else. On a phone the first words have to come with the press itself, or the voice stays silent.
 */
const DOOR = "This tests your page. It is not what being blind is like.";
const heardAt = ({ stop, box }: Place) => (box ? sayBox(box) : spoken(stop.pieces).trim());

interface Props {
  blocks: Block[];
  boxes: Boxes;
  /** The line to start at. */
  start: number;
  /** The light is on again. What was typed is handed over, and kept nowhere. */
  onLight: (typed: Typed) => void;
}

export function Dark({ blocks, boxes, start, onLight }: Props) {
  const [touch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [stops, questions] = useMemo(() => {
    const end = `End of the worksheet.${touch ? "" : " Escape turns the light on."}`;
    return [[...stopsOf(blocks, boxes), { id: "end", line: blocks.length, pieces: [{ text: end }] }], questionsOf(blocks, boxes)];
  }, []);
  const first: Place = { stop: stops.find(({ line }) => line >= start)! };
  const [fades] = useState(() => !byKeyboard());
  const voice = useVoiceState();
  /** The teacher turned the voice off, because it is late, or because a screen reader is talking as well. */
  const [mute, setMute] = useState(false);
  /** Nowhere yet, as long as the first sentence is said. */
  const [place, setPlace] = useState<Place>();
  const [typed, setTyped] = useState<Typed>(new Map());
  const dialog = useRef<HTMLDialogElement>(null);
  const keys = useRef<HTMLDivElement>(null);

  const box = place?.box;
  const next = nextBox(stops, questions, place ?? first, 1);
  const words = place ? heardAt(place) : DOOR;
  const at = useReadingAt(words);

  /** Reads on from here, line by line, until there is something to answer. With the voice off every line waits. */
  async function go(to: Place, silent = mute) {
    setPlace(to);
    if (silent) return;
    const text = heardAt(to);
    const answer = to.box && typed.get(to.box.name);
    const done = await play(text, answer ? `${text}, ${answer}` : text);
    if (!done || to.box) return;
    const next = readOn(stops, to);
    if (next?.box)
      setPlace(next); // its name was heard with the line
    else if (next) void go(next);
  }
  const back = () => void go(place ? lineBefore(stops, place) : first);
  const on = () => {
    const next = place ? readOn(stops, place) : first;
    if (next) void go(next); // the end is said once
  };
  const light = () => dialog.current!.close();

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
    keys.current!.focus();
    void play(DOOR, DOOR).then((done) => void (done && go(first)));
    // An iPhone lays its keyboard over the page, and only this tells how much is left to see.
    const view = visualViewport!;
    const fit = () =>
      view.scale === 1 && Object.assign(dialog.current!.style, { height: `${view.height}px`, top: `${view.offsetTop}px` });
    for (const type of ["resize", "scroll"]) view.addEventListener(type, fit);
    return () => {
      stop();
      for (const type of ["resize", "scroll"]) view.removeEventListener(type, fit);
    };
  }, []);
  useEffect(() => {
    if (box) return; // it has the focus, and is in view
    dialog.current!.scrollTo(0, 0);
    // The box that had the focus is gone, and the keys still have to arrive.
    if (!dialog.current!.contains(document.activeElement)) keys.current!.focus({ preventScroll: true });
  }, [place]);

  function press(event: KeyboardEvent) {
    const { key, target, repeat, shiftKey, altKey, ctrlKey, metaKey, nativeEvent } = event;
    if (altKey || ctrlKey || metaKey || nativeEvent.isComposing) return;
    const button = target instanceof HTMLButtonElement;
    const long = target instanceof HTMLTextAreaElement && target; // there the arrows go through the answer first
    // The Enter that turned the light off may still be held, and must not run through to the end.
    if (repeat && (key === "Enter" ? !long : key === " " && !box)) return event.preventDefault();
    if (key === "ArrowDown" && !(long && long.selectionEnd < long.value.length)) on();
    else if (key === "ArrowUp" && !(long && long.selectionStart > 0)) back();
    else if (key === "Tab" && !(button && box)) {
      const next = nextBox(stops, questions, place ?? first, shiftKey ? -1 : 1);
      if (!next) return; // on to the buttons
      void go(next);
    } else if (key === "Enter" && !button && !long) {
      if (!box) on();
      else if (next) void go(next);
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
      className={`top-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[#000] text-band-foreground scheme-dark forced-color-adjust-none backdrop:bg-[#000] roomy:scroll-pb-48 ${fades ? "appear backdrop:animate-[appear_220ms]" : ""}`}
    >
      {/* An application: a screen reader hands every key to it. */}
      <div
        ref={keys}
        role="application"
        aria-label="Lights off"
        tabIndex={-1}
        onKeyDown={press}
        className="flex min-h-full flex-col px-5 sm:px-22"
      >
        <p id="dark-how" className="sr-only">
          {DOOR} A voice reads the page. Down and Up change the line, Tab goes to the next box, and Escape turns the light on. If
          your screen reader is talking too, the last button turns this voice off.
        </p>
        <div
          className={`flex-1 pt-[8vh] pb-6 leading-[1.2] sm:pt-[18vh] ${words.length > 200 ? "text-[clamp(1.375rem,min(3vw,5vh),2.375rem)]" : "text-[clamp(1.75rem,min(4.7vw,7.5vh),3.75rem)]"}`}
        >
          <p aria-hidden className="font-medium text-pretty wrap-break-word">
            {place ? <Words text={words} at={at} /> : DOOR}
          </p>
          {box && (
            <Field
              key={box.name}
              box={box}
              value={typed.get(box.name) ?? ""}
              placeholder={touch ? "Tap to answer" : undefined}
              enterKeyHint={box.rows ? "enter" : next ? "next" : "done"}
              onType={(value) => {
                if (!mute) void play("a key", echo(typed.get(box.name) ?? "", value));
                setTyped(new Map(typed).set(box.name, value));
              }}
            />
          )}
          {/* With this voice off, a screen reader finds the words here. A box it names by itself. */}
          <p aria-live="polite" className="sr-only">
            {(mute || voice === "none") && !box && words}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-[#000] pt-3 pb-5 text-lg text-band-muted sm:pb-11 roomy:sticky roomy:bottom-0">
          <div className="flex gap-2 pointer-coarse:w-full">
            {touch && (
              <>
                <Key onClick={back}>Line before</Key>
                <Key onClick={on}>Next</Key>
              </>
            )}
            <Key onClick={light}>Lights on</Key>
          </div>
          <p className="empty:hidden">
            {voice === "none" && "This browser has no English voice of its own, so the words show without sound. "}
            {!touch &&
              (!box
                ? `Down and Up change the line.${next ? " Tab goes to the next box." : ""}`
                : box.rows
                  ? "Type your answer. Escape turns the light on."
                  : `Type your answer. Enter ${next ? "goes to the next box" : "turns the light on"}.`)}
          </p>
          {voice !== "none" && (
            <button
              type="button"
              className="min-h-11 underline underline-offset-4 pointer-fine:ml-auto"
              onClick={() => {
                stop();
                setMute(!mute);
                if (mute) void go(place ?? first, false);
              }}
            >
              {mute ? "Turn the voice on" : "Turn the voice off"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** The words come out of the dark one by one, as they are said. */
function Words({ text, at }: { text: string; at: number }) {
  const end = at < 0 ? text.length : at + /^\s*\S*/.exec(text.slice(at))![0].length;
  const last = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (at >= 0) last.current!.scrollIntoView({ block: "nearest" });
  }, [at]);
  return (
    <>
      {text.slice(0, end)}
      <span ref={last} />
      <span className="opacity-0">{text.slice(end)}</span>
    </>
  );
}

interface FieldProps extends Pick<ComponentProps<"input">, "value" | "placeholder" | "enterKeyHint"> {
  box: Box;
  onType: (value: string) => void;
}

function Field({ box: { name, rows }, onType, ...props }: FieldProps) {
  const Kind = rows ? "textarea" : "input";
  /** The thick cursor would hide the letter it stands on, so it is only there after the last one. */
  const [atEnd, setAtEnd] = useState(true);
  return (
    <Kind
      autoFocus
      aria-label={name}
      onFocus={({ target }) => target.setSelectionRange(target.value.length, target.value.length)}
      onSelect={({ currentTarget }) => setAtEnd(currentTarget.selectionStart === currentTarget.value.length)}
      onChange={({ target }) => onType(target.value)}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      className={`mt-5 block max-w-full min-w-[2em] resize-none border-b-4 border-to-come pb-1.5 font-bold caret-[#fff] outline-none field-sizing-content placeholder:font-medium placeholder:text-band-muted focus:border-[#fff] focus-visible:shadow-none placeholder-shown:[caret-shape:auto] ${atEnd ? "[caret-shape:block]" : ""}`}
      {...props}
    />
  );
}

function Key(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="min-h-14 rounded-control bg-band-foreground px-5 font-bold text-ink hover:bg-band-muted pointer-coarse:min-h-18 pointer-coarse:flex-1 pointer-coarse:px-1"
      {...props}
    />
  );
}
