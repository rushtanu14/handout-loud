import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { DropNotes, useDrop } from "@/components/drop";
import { openSample, useDesk } from "@/lib/desk";
import { spoken } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { play, stop, useReadingAt, useVoiceState } from "@/lib/voice";
import { FirstView, type Light, WIDE } from "./first-view";
import { HEARD, reach } from "./line";
import "./lamp.css";
import places from "./scene.json";

let crossed = false; // the lamp comes by itself once, not again when the teacher comes back to this page

/** The first view of the start page. `children` come below it. */
export function Lamp({ children }: { children?: ReactNode }) {
  const { reading, kept } = useDesk();
  const { over, tried, choose, picker } = useDrop();
  const at = useReadingAt("lamp");
  const voice = useVoiceState();
  const scene = useRef<HTMLDivElement>(null);
  const [{ light, still }, setLight] = useState<{ light: Light; still: boolean }>(() => ({ light: crossed || byKeyboard() ? "loud" : "first", still: byKeyboard() }));
  const [played, setPlayed] = useState(false);
  const [more] = useState(kept.length > 0); // known at once only on the way back from a worksheet. Later it would make the page jump
  const turn = (light: Light) => setLight({ light, still: byKeyboard() });

  // The lamp waits for both pictures, so it never crosses an empty table.
  useEffect(() => {
    let left = false;
    const pictures = Array.from(scene.current!.querySelectorAll("img"), (picture) => picture.decode());
    void Promise.allSettled([...pictures, new Promise((resolve) => setTimeout(resolve, 250))]).then(() => {
      if (left) return;
      crossed = true;
      setLight((now) => (now.light === "first" ? { light: "loud", still: false } : now));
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
      still={still}
      at={at}
      over={over}
      reading={reading}
      tried={tried}
      silent={voice === "none" && (played || at >= 0)}
      more={more}
      scene={scene}
      onOpen={choose}
      onSample={openSample}
      onPlay={() => {
        if (at >= 0) return stop();
        turn("loud");
        void play("lamp", spoken(HEARD)).then(() => setPlayed(true));
      }}
      onLight={(light) => {
        if (light === "paper") stop();
        turn(light);
      }}
      notes={
        <>
          {picker}
          <DropNotes />
        </>
      }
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
      const [x, y] = reach([(clientX - left) / width, (clientY - top) / height], places[matchMedia(WIDE).matches ? "wide" : "tall"]);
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
