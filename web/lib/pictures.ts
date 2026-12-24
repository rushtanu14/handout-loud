import { textBlocks } from "../../core/text.ts";
import type { Worksheet } from "../../core/types.ts";

/** Marks of the details a camera or an editor puts in a file, such as the place where a photo was taken. */
const DETAILS = /Exif\0\0|eXIf|EXIF|ns\.adobe\.com\/xap|com\.adobe\.xmp|Photoshop 3\.0/;

/** Draws a picture again when its file holds more than Word shows: parts that are cut off, which may hold the answers, or details about where and when it was made. */
export async function cleanPictures({ blocks }: Worksheet) {
  for (const { block } of textBlocks(blocks)) {
    for (const part of block.parts) {
      if (part.type !== "image" || !part.src || !(part.crop || DETAILS.test(atob(part.src.slice(part.src.indexOf(",") + 1))))) continue;
      const whole = new Image();
      whole.src = part.src;
      try {
        await whole.decode();
      } catch {
        continue; // when parts are cut off it stays off the page, and the teacher is told
      }
      const [left, top, right, bottom] = part.crop ?? [0, 0, 0, 0];
      const sheet = document.createElement("canvas");
      sheet.width = Math.round(whole.naturalWidth * (1 - left - right));
      sheet.height = Math.round(whole.naturalHeight * (1 - top - bottom));
      sheet.getContext("2d")!.drawImage(whole, -whole.naturalWidth * left, -whole.naturalHeight * top);
      const drawn = sheet.toDataURL(/^data:image\/\w+/.exec(part.src)![0].slice(5), 0.9);
      if (drawn === "data:,") continue; // nothing is left of it, or it is too large to draw
      part.src = drawn;
      delete part.crop;
    }
  }
}
