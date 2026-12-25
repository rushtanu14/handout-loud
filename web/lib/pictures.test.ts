// Which picture files hold more than a picture. How such a one is drawn again is in web/e2e.test.ts, because it takes a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isBare } from "./pictures.ts";

const bytes = (text: string) => Buffer.from(text, "latin1");
const png = (...parts: [name: string, inside?: string][]) =>
  Buffer.concat([
    bytes("\x89PNG\r\n\x1a\n"),
    ...parts.map(([name, inside = ""]) => {
      const part = Buffer.alloc(12 + inside.length);
      part.writeUInt32BE(inside.length);
      part.write(name + inside, 4, "latin1");
      return part;
    }),
  ]);
const part = (kind: number, inside: string) =>
  Buffer.concat([Buffer.from([0xff, kind, (inside.length + 2) >> 8, (inside.length + 2) & 255]), bytes(inside)]);
const jpeg = (...parts: Buffer[]) => Buffer.concat([bytes("\xff\xd8"), ...parts, bytes("\xff\xd9")]);
const JFIF = part(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\0\0");
const TABLES = Buffer.concat([part(0xdb, "tables"), part(0xc0, "size"), part(0xc4, "codes")]);
const scan = (picture: string) => Buffer.concat([part(0xda, "start"), bytes(picture)]);
const PICTURE = scan("\x12\xff\0\x34\xff\xd0\x56"); // FF in the picture itself, and a mark to start again from

test("a file with a picture and nothing else is passed on as it is", () => {
  assert.ok(
    isBare(
      png(
        ["IHDR", "size"],
        ["sRGB", "\0"],
        ["gAMA", "...."],
        ["pHYs", "........."],
        ["PLTE", "colors"],
        ["tRNS", "\0"],
        ["IDAT", "picture"],
        ["IDAT", "more"],
        ["IEND"],
      ),
    ),
  );
  assert.ok(isBare(jpeg(JFIF, TABLES, PICTURE)));
  assert.ok(
    isBare(jpeg(part(0xee, "Adobe\0d\0\0\0\0\x01"), TABLES, PICTURE, part(0xc4, "codes"), PICTURE)),
    "a picture that comes in steps",
  );
});

test("a file with anything else in it has to be drawn again", () => {
  const files: Record<string, Buffer> = {
    ...Object.fromEntries(
      ["tEXt", "zTXt", "iTXt", "eXIf", "tIME", "iCCP", "new1"].map((name) => [
        name,
        png(["IHDR", "size"], [name, "Author\0Carla Diaz"], ["IDAT", "picture"], ["IEND"]),
      ]),
    ),
    "an older PNG behind the end": Buffer.concat([
      png(["IHDR", "size"], ["IDAT", "picture"], ["IEND"]),
      bytes("the rest of a longer picture"),
    ]),
    "a PNG that is cut short": png(["IHDR", "size"], ["IDAT", "picture"]),
    Exif: jpeg(part(0xe1, "Exif\0\0MM\0*37 degrees north"), TABLES, PICTURE),
    XMP: jpeg(JFIF, part(0xe1, "http://ns.adobe.com/xap/1.0/\0GPSLatitude"), TABLES, PICTURE),
    "the words of a press photo": jpeg(JFIF, part(0xed, "Photoshop 3.0\x008BIM London, Ms. Diaz"), TABLES, PICTURE),
    "a comment": jpeg(JFIF, part(0xfe, "taken at 12 Elm Street"), TABLES, PICTURE),
    "a comment after the picture": jpeg(JFIF, TABLES, PICTURE, part(0xfe, "taken at 12 Elm Street")),
    "a small copy": jpeg(part(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\x01\x01RGB"), TABLES, PICTURE),
    "words behind the end": Buffer.concat([jpeg(JFIF, TABLES, PICTURE), bytes("51.5 north")]),
    "a JPEG that is cut short": jpeg(JFIF, TABLES, PICTURE).subarray(0, -2),
    GIF: bytes("GIF89a"),
    WebP: bytes("RIFF\0\0\0\0WEBPVP8 "),
    nothing: bytes(""),
  };
  for (const [name, file] of Object.entries(files)) assert.equal(isBare(file), false, name);
});
