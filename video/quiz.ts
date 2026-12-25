// The other worksheet in the film: a biology quiz, typed in a hurry. We made it up. Node makes the file, so the recorder hands it
// to the app.
import { image, makeDocx, p, run } from "../core/sample.ts";

/** A cell with three pointers. Whoever pasted it in wrote nothing about it. */
export const CELL = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="480" font-family="Arial" font-size="44" stroke="#333" stroke-width="5" fill="none">
  <ellipse cx="430" cy="240" rx="330" ry="210" fill="#e7efe2"/><circle cx="380" cy="230" r="92" fill="#cbb9d9"/><circle cx="395" cy="245" r="30" fill="#8a72a4"/>
  <ellipse cx="600" cy="150" rx="70" ry="34" fill="#e8b98f"/><ellipse cx="590" cy="335" rx="70" ry="34" fill="#e8b98f"/>
  <path d="M740 150L820 90M400 200L820 230M640 345L820 390"/><g stroke="none" fill="#222"><text x="834" y="104">A</text><text x="834" y="245">B</text><text x="834" y="406">C</text></g></svg>`;

const bold = "<w:b/>";
const row = (...cells: string[]) => `<w:tr>${cells.map((text) => `<w:tc>${p(text && run(text))}</w:tc>`).join("")}</w:tr>`;
const BODY = [
  p(run("Unit 4 Quiz: Cells", bold)),
  p(run("Name ____________________  Period ______")),
  p(run("Word bank:   nucleus   ribosome   mitochondria   membrane")),
  p(run("1. The ______________ controls what the cell does.")),
  p(run("2. Label parts A, B and C.")),
  p(image(3, "Picture 3", 3.6, 1.92)),
  p(run("A ____________   B ____________   C ____________")),
  p(run("3. Circle the right word: Plants make food by respiration / photosynthesis.")),
  p(run("4. True or False: A bacterium is about 10") + run("-6", '<w:vertAlign w:val="superscript"/>') + run(" m long.   T   F")),
  p(run("5. Finish the table.")),
  `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="4200"/></w:tblGrid>${[row("Part", "Job"), row("Mitochondria", ""), row("Chloroplast", "")].join("")}</w:tbl>`,
  p(""),
  p(run("Answer key", bold)),
  p(run("1. nucleus")),
  p(run("2. A membrane, B nucleus, C mitochondria")),
  p(run("3. photosynthesis")),
  p(run("4. True")),
  p(run("5. release energy, make food")),
].join("");

export const quiz = (cell: Uint8Array) =>
  makeDocx(BODY, [["rIdImg3", "image", "media/cell.png"]], { "word/media/cell.png": new Uint8Array(cell) });
