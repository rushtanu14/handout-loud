import { textBlocks } from "../../core/text.ts";
import type { Worksheet } from "../../core/types.ts";

/** Cuts off the parts of a picture that Word only hides. They may hold the answers, and hiding them again would still hand them out. */
export async function cutPictures({ blocks }: Worksheet) {
  for (const { block } of textBlocks(blocks)) {
    for (const part of block.parts) {
      if (part.type !== "image" || !part.crop || !part.src) continue;
      const whole = new Image();
      whole.src = part.src;
      try {
        await whole.decode();
      } catch {
        continue; // it stays off the page, and the teacher is told
      }
      const [left, top, right, bottom] = part.crop;
      const sheet = document.createElement("canvas");
      sheet.width = Math.round(whole.naturalWidth * (1 - left - right));
      sheet.height = Math.round(whole.naturalHeight * (1 - top - bottom));
      sheet.getContext("2d")!.drawImage(whole, -whole.naturalWidth * left, -whole.naturalHeight * top);
      const cut = sheet.toDataURL(/^data:image\/\w+/.exec(part.src)![0].slice(5), 0.9);
      if (cut === "data:,") continue; // nothing is left of it, or it is too large to draw
      part.src = cut;
      delete part.crop;
    }
  }
}
