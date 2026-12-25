import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { DropNotes, take, useDrop } from "@/components/drop";
import { openSample, trySample, useDesk } from "@/lib/desk";
import { spoken } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { play, stop, useReadingAt, useVoiceState } from "@/lib/voice";
import { FirstView, type Light, WIDE } from "./first-view";
import { reach, SAYS } from "./line";
import "./lamp.css";
import places from "./scene.json";

// What was pressed while this script was still loading: a file, whose dialog may still be open, or the sample.
const early = document.querySelector<HTMLInputElement>(".lamp input");
const sample = location.hash === "#sample";
if (sample) history.replaceState(null, "", "/");
if (early?.files!.length) take(early);
else if (sample) void trySample();
early?.addEventListener("change", () => take(early));

/** How long the plain sheet lies there before the lamp comes, so it is seen what the domes cover. */
const PLAIN_MS = 1000;
let crossed = false; // the lamp comes by itself once, not again when the teacher comes back to this page

/** The first view of the start page. `children` come below it. */
export function Lamp({ children }: { children?: ReactNode }) {
  const { reading, kept, unkept } = useDesk();
  const { over, tried } = useDrop();
  const at = useReadingAt("lamp");
  const voice = useVoiceState();
  const scene = useRef<HTMLDivElement>(null);
  const [{ light, from, still }, setLight] = useState<{ light: Light; from?: Light; still: boolean }>(() => ({
    light: crossed || byKeyboard() ? "loud" : "first",
    still: byKeyboard(),
  }));
  const [third, setThird] = useState<"asked" | "there">();
  const [played, setPlayed] = useState(false);
  const ask = () => setThird((now) => now ?? "asked");
  const turn = (light: Light) => setLight((now) => (now.light === light ? now : { light, from: now.light, still: byKeyboard() }));

  // The lamp waits for both pictures, so it never crosses an empty table. The one of the fixed page comes after them.
  useEffect(() => {
    document.documentElement.style.removeProperty("--pressed");
    let left = false;
    const [paper, lit] = scene.current!.querySelectorAll("img");
    const seen = paper.decode().then(() => new Promise((resolve) => setTimeout(resolve, PLAIN_MS)));
    void Promise.allSettled([seen, lit.decode()]).then(() => {
      if (left) return;
      crossed = true;
      setLight((now) => (now.light === "first" ? { light: "loud", from: "first", still: false } : now));
      ask();
    });
    return () => {
      left = true;
      stop();
    };
  }, []);
  useHand(scene, light === "loud" && at < 0);

  return (
    <FirstView
      light={light}
      from={from}
      still={still}
      third={third}
      at={at}
      over={over}
      reading={reading}
      tried={tried}
      silent={voice === "none" && played}
      kept={kept.length > 0}
      scene={scene}
      onFile={take}
      onSample={(event) => {
        event.preventDefault();
        void openSample();
      }}
      onSheet={({ clientX, clientY }) => {
        if (reading || unkept) return; // a press beside a button must not cost the worksheet that this browser does not keep
        const far = Math.hypot(Math.max(clientX, innerWidth - clientX), Math.max(clientY, innerHeight - clientY));
        document.documentElement.style.setProperty("--pressed", `${far}px at ${clientX}px ${clientY}px`);
        void trySample();
      }}
      onPlay={() => {
        if (at >= 0) return stop();
        const says = light === "fixed" ? "fixed" : "loud";
        turn(says);
        setPlayed(true);
        void play("lamp", spoken(SAYS[says]));
      }}
      onLight={(next) => {
        if (next !== light) stop();
        if (next === "fixed") ask();
        turn(next);
      }}
      onThird={() => setThird("there")}
      notes={<DropNotes />}
    >
      {children}
    </FirstView>
  );
}

/** The lamp follows the hand slowly, while it is `free` to. Fingers have no place to follow until they press. */
function useHand(scene: RefObject<HTMLDivElement | null>, free: boolean) {
  const lamp = useRef({ x: 0, y: 0, toX: 0, toY: 0, frame: 0 }).current;
  useEffect(() => {
    if (!free || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const table = scene.current!.querySelector(".lamp-table")!;
    const light = table.querySelector<HTMLElement>(".lamp-dark > div")!;
    const go = (toX: number, toY: number) => {
      Object.assign(lamp, { toX, toY });
      let last = performance.now();
      const step = (now: number) => {
        const part = 1 - Math.exp((last - now) / 160); // the same speed on every screen, whatever its rate
        last = now;
        lamp.x += (lamp.toX - lamp.x) * part;
        lamp.y += (lamp.toY - lamp.y) * part;
        light.style.translate = `${lamp.x}px ${lamp.y}px`;
        lamp.frame = Math.hypot(lamp.toX - lamp.x, lamp.toY - lamp.y) > 0.5 ? requestAnimationFrame(step) : 0;
      };
      lamp.frame ||= requestAnimationFrame(step);
    };
    const move = ({ clientX, clientY }: MouseEvent) => {
      const { left, top, width, height } = table.getBoundingClientRect();
      const [x, y] = reach(
        [(clientX - left) / width, (clientY - top) / height],
        places[matchMedia(WIDE).matches ? "wide" : "tall"],
      );
      go(x * width, y * height);
    };
    const home = () => go(0, 0);
    const listening = new AbortController();
    const { signal } = listening;
    addEventListener("pointermove", move, { signal, passive: true });
    addEventListener("dragover", move, { signal, passive: true });
    document.documentElement.addEventListener("pointerleave", home, { signal });
    return () => {
      listening.abort();
      home();
    };
  }, [free]);
}
