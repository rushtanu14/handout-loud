// The top of the sample worksheet, printed: the same words as public/sample.docx, set large enough to film from close up.
// One unit is the distance between two domes, so a slab is 3 by 3 and exactly covers a line of print.

export const PAGE = { width: 90, depth: 66 };
/** The four blanks: where each begins (x, z) and how many slabs long it is. The last two answer question 1. */
export const BLANKS = [[18.4, 14.95, 10], [58.4, 14.95, 7], [22, 44.2, 4], [48.4, 44.2, 4]] as const;

/** With `answers`, question 1 is filled in. */
export function printed(answers: string[] = []) {
  const canvas = document.createElement("canvas");
  const scale = 64;
  canvas.width = PAGE.width * scale;
  canvas.height = PAGE.depth * scale;
  const pen = canvas.getContext("2d")!;
  pen.scale(scale, scale);
  pen.fillStyle = "#f7f5f0";
  pen.fillRect(0, 0, PAGE.width, PAGE.depth);
  pen.fillStyle = pen.strokeStyle = "#1b1a18";
  const write = (x: number, y: number, size: number, words: string, face = "Arial", style = "") => {
    pen.font = `${style} ${size}px ${face}`;
    pen.fillText(words, x, y);
    return x + pen.measureText(words).width;
  };
  const rule = (x: number, y: number, long: number, thick = 0.16) => pen.fillRect(x, y, long, thick);
  const SERIF = "'STIX Two Text', 'Times New Roman'";

  write(10, 10, 4.2, "Motion and Quadratics Practice", "Arial", "bold");
  write(10, 17.4, 2.7, "Name:");
  rule(18.4, 17.8, 30);
  write(51, 17.4, 2.7, "Date:");
  rule(58.4, 17.8, 21);

  let x = write(10, 27, 2.9, "1.  Use the formula below to solve x");
  x = write(x + 0.1, 25.9, 1.9, "2");
  write(x + 0.6, 27, 2.9, "− 5x + 6 = 0.");

  // x = (−b ± √(b² − 4ac)) / 2a
  x = write(15, 36.3, 3.6, "x", SERIF, "italic");
  x = write(x + 0.7, 36.3, 3.6, "=", SERIF);
  const left = x + 1;
  x = write(left, 34.2, 3.2, "−", SERIF);
  x = write(x + 0.1, 34.2, 3.2, "b", SERIF, "italic");
  x = write(x + 0.6, 34.2, 3.2, "±", SERIF);
  const root = x + 0.5;
  x = write(root + 1.9, 34.2, 3.2, "b", SERIF, "italic");
  x = write(x + 0.1, 33.1, 2, "2", SERIF);
  x = write(x + 0.6, 34.2, 3.2, "−", SERIF);
  x = write(x + 0.6, 34.2, 3.2, "4", SERIF);
  const right = write(x + 0.05, 34.2, 3.2, "ac", SERIF, "italic") + 0.3;
  pen.lineWidth = 0.17;
  pen.beginPath();
  for (const [i, [px, py]] of [[0, 33], [0.45, 32.7], [1, 34.6], [1.8, 31.3], [right - root, 31.3]].entries()) pen[i ? "lineTo" : "moveTo"](root + px, py);
  pen.stroke();
  rule(left, 35.1, right - left);
  x = write((left + right) / 2 - 1.8, 38.4, 3.2, "2", SERIF);
  write(x + 0.05, 38.4, 3.2, "a", SERIF, "italic");

  const [, , [a, z, slabs], [b]] = BLANKS;
  const line = z + 2.35;
  write(a - 6.6, line, 3.1, "x  =");
  rule(a, line + 0.25, slabs * 3);
  write(b - 11.6, line, 3.1, "or  x  =");
  rule(b, line + 0.25, slabs * 3);
  answers.forEach((answer, i) => write([a, b][i] + 5, line - 0.15, 3.3, answer, "Arial", "bold"));

  x = write(10, 57, 2.9, "2.  Find the value of");
  pen.textAlign = "center";
  write(x + 3.6, 55.2, 2.5, "x² + 1", SERIF, "italic");
  rule(x + 0.8, 56, 5.6, 0.14);
  write(x + 3.6, 58.6, 2.5, "2x", SERIF, "italic");
  pen.textAlign = "left";
  write(x + 7.4, 57, 2.9, "when x = 3. Show your work.");
  return { picture: canvas, ...PAGE };
}
