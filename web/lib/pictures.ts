// Takes everything out of a picture that is not the picture, before it can reach the student page.
import { strFromU8, strToU8 } from "fflate";
import { textBlocks } from "../../core/text.ts";
import type { Worksheet } from "../../core/types.ts";

/** The parts of a PNG that say how it looks. The others hold words, a date or a place. */
const LOOKS = new Set(["IHDR", "PLTE", "tRNS", "gAMA", "cHRM", "sRGB", "sBIT", "bKGD", "pHYs", "IDAT", "IEND"]);

/**
 * Whether a file holds a picture and nothing else. Cameras add the place and the time, editors add names and a small copy from
 * before a part was cut off, and some programs leave the rest of an older picture behind the end. PNG and JPEG are the two that
 * Word saves. Any other kind counts as more than a picture.
 */
export function isBare(file: Uint8Array): boolean {
  const view = new DataView(file.buffer, file.byteOffset, file.length);
  if (strFromU8(file.subarray(0, 8), true) === "\x89PNG\r\n\x1a\n") {
    // A row of parts: a length, a name, that many bytes, and a checksum.
    for (let at = 8; at + 12 <= file.length;) {
      const name = strFromU8(file.subarray(at + 4, at + 8), true);
      if (!LOOKS.has(name)) return false;
      at += 12 + view.getUint32(at);
      if (name === "IEND") return at === file.length;
    }
  }
  if (file[0] === 0xff && file[1] === 0xd8) {
    // A row of parts too: FF, a number for the kind, and a length that counts itself.
    for (let at = 2; at + 4 <= file.length;) {
      const [mark, kind, size] = [file[at], file[at + 1], view.getUint16(at + 2)];
      const looks =
        (kind >= 0xc0 && kind <= 0xcf) ||
        [0xda, 0xdb, 0xdd].includes(kind) ||
        (kind === 0xe0 && size === 16) ||
        (kind === 0xee && size === 14); // the last two are longer when there is more in them, such as a small copy
      if (mark !== 0xff || !looks) return false;
      at += 2 + size;
      // The picture itself follows kind DA and has no length. In it, FF stands in front of 00 or of D0 to D7.
      if (kind === 0xda)
        for (at = file.indexOf(0xff, at); at > 0 && (!file[at + 1] || (file[at + 1] & 0xf8) === 0xd0);)
          at = file.indexOf(0xff, at + 2);
      if (at < 0) return false;
      if (file[at + 1] === 0xd9) return at + 2 === file.length;
    }
  }
  return false;
}

/**
 * Draws a picture again when its file holds more than Word shows: parts that are cut off, which may hold the answers, or details
 * about where, when and by whom it was made.
 */
export async function cleanPictures({ blocks }: Worksheet) {
  for (const { block } of textBlocks(blocks)) {
    for (const part of block.parts) {
      if (part.type !== "image" || !part.src) continue;
      const file = strToU8(atob(part.src.slice(part.src.indexOf(",") + 1)), true);
      if (!part.crop && isBare(file)) continue;
      const whole = new Image();
      whole.src = part.src;
      if (!part.crop) part.src = null; // like one that is cut, it stays off the page until it is drawn again, and the teacher is told
      try {
        await whole.decode();
      } catch {
        continue;
      }
      const [left, top, right, bottom] = part.crop ?? [0, 0, 0, 0];
      const sheet = document.createElement("canvas");
      sheet.width = Math.round(whole.naturalWidth * (1 - left - right));
      sheet.height = Math.round(whole.naturalHeight * (1 - top - bottom));
      sheet.getContext("2d")!.drawImage(whole, -whole.naturalWidth * left, -whole.naturalHeight * top);
      const drawn = sheet.toDataURL(file[0] === 0xff ? "image/jpeg" : "image/png", 0.9);
      if (drawn === "data:,") continue; // nothing is left of it, or it is too large to draw
      part.src = drawn;
      delete part.crop;
    }
  }
}
