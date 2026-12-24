import { renderAsync } from "docx-preview";
import { useEffect, useRef, useState } from "react";
import { repack } from "../../core/read-docx.ts";
import { textBlocks } from "../../core/text.ts";
import type { Block } from "../../core/types.ts";
import { align, mark } from "@/lib/align";
import { byKeyboard } from "@/lib/motion";

const SIDE = 20; // the page's own side margins are mostly air, so they shrink to this and the words get larger

/** The Word file as it looks, with the current line lit. Only for eyes: the same words are in the list beside it. */
export function Paper({ bytes, blocks, current }: { bytes: Uint8Array<ArrayBuffer>; blocks: Block[]; current: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<(Element | undefined)[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // A shadow root keeps the page's own styles off the worksheet, and the worksheet's off the page.
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" });
    const styles = document.createElement("div");
    const body = document.createElement("div");
    const ours = document.createElement("style");
    ours.textContent = `
      .docx-wrapper { background: none; padding: 0; gap: 24px; }
      .docx-wrapper > section.docx { padding-inline: ${SIDE}px !important; width: calc(var(--words) + ${2 * SIDE}px) !important; margin: 0; border-radius: 4px; box-shadow: var(--paper-shadow); }
      [data-here] { --lit: oklch(0.86 0.175 90 / 0.55); background: var(--lit) !important; box-shadow: -8px 0 var(--lit), 8px 0 var(--lit); }
      /* A tint would change the colours in a picture, so a picture gets a frame. */
      [data-here]:has(img) { background: none !important; box-shadow: 0 0 0 5px oklch(0.86 0.175 90); }
      @media (forced-colors: active) { [data-here] { outline: 4px solid Highlight; outline-offset: 4px; } }`;
    root.replaceChildren(styles, ours, body);
    let sizes: ResizeObserver | undefined;
    renderAsync(repack(bytes), body, styles, { ignoreHeight: true, renderAltChunks: false })
      .then(() => {
        const widths = Array.from(body.querySelectorAll<HTMLElement>("section.docx"), ({ style }) => {
          // In points, as the file has them. A file that does not say gets a Letter page.
          const words = parseFloat(style.width) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) || 468;
          style.setProperty("--words", `${words}pt`);
          return (words * 4) / 3 + 2 * SIDE;
        });
        sizes = new ResizeObserver(([{ contentRect }]) => (body.style.zoom = String(contentRect.width / Math.max(...widths))));
        sizes.observe(host.current!);
        // docx-preview draws stray signs in the equations it does not know, so ours take their place.
        const drawn = body.querySelectorAll("math");
        const read = Array.from(textBlocks(blocks), ({ block }) => block.parts.filter((part) => part.type === "math")).flat();
        if (drawn.length === read.length) drawn.forEach((equation, i) => (equation.outerHTML = read[i].mathml));
        const all = [...body.querySelectorAll("article > p, article > table")];
        setDrawn(align(blocks, all.map(mark)).map((at) => all[at]));
      })
      .catch(() => setFailed(true));
    return () => sizes?.disconnect();
  }, [bytes, blocks]);

  useEffect(() => {
    const here = drawn?.slice(0, current + 1).findLast((element) => element); // text boxes are drawn with the line above them
    if (!here) return;
    here.setAttribute("data-here", "");
    const box = scroller.current!;
    const { top, height } = here.getBoundingClientRect();
    const middle = top - box.getBoundingClientRect().top - Math.max(24, (box.clientHeight - height) / 2);
    box.scrollBy({ top: middle, behavior: byKeyboard() ? "instant" : "smooth" });
    return () => here.removeAttribute("data-here");
  }, [drawn, current]);

  if (failed) return <p className="p-6 text-lg">The page could not be drawn. Every line that could be read is still in the list.</p>;
  return (
    <div ref={scroller} aria-hidden tabIndex={-1} className="h-full overflow-y-auto overscroll-contain contain-paint px-2 py-3 sm:px-4 lg:py-6 lg:pl-8">
      <div ref={host} inert className="dark:brightness-[0.82]" />
    </div>
  );
}
