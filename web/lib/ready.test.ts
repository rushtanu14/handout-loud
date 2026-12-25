import assert from "node:assert/strict";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { type Box, boxesOf } from "../../core/boxes.ts";
import { groupsOf } from "../../core/groups.ts";
import { review, say } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import { makeDocx, p, run } from "../../core/sample.ts";
import { ready, withSteps } from "./engine.ts";
import { missingIn } from "./missing.ts";

before(() => ready);

/**
 * Pieces of worksheets that came out wrong once, and a few that must stay quiet. "# " is a title, "*" is bold, " | " parts the
 * cells of a table, unless "!" stands before the line. Then what is still missing after the one press, by line, the line of each
 * box, and what is heard in the lines that sounded wrong.
 */
const SHEETS: [sheet: string, missing: string, boxes: string, heard?: string[]][] = [
  [
    "Name: ____\n1. Why does a gas fill its container? ____\nANSWER KEY (Teacher Copy)\n1. A gas fills its container.",
    "3 answer-key",
    "1 2",
  ],
  ["1. What is iron? ____\nAnswer Key – Teacher Only\n1. A metal.", "2 answer-key", "1"],
  ["1. What is iron? ____\nPossible Answers\n1. A metal.", "2 answer-key", "1"],
  ["1. What is iron? ____\nMark scheme\n1. A metal.", "2 answer-key", "1"],
  ["1. What is iron? ____\nKey terms\nTeacher: Ms. Raman", "", "1"],
  ["Write a letter to a cousin in California. Tell what you see.\nDear ____,\n\n\n\n\n\n\nYour cousin,\n____", "", "1 2 4"],
  ["Write a story about a dragon.\nTitle: ____", "", "1 2"],
  ["Volume = final level – starting level\n1. What is volume? ____", "1 sign", "2", ["Volume equals final level starting level"]],
  ["S = subject – V = verb\n1 foot = 12 inches – learn it\n1. What is a foot? ____", "", "3"],
  ["  45\t62\t81\n- 17\t- 28\t- 36\n1. What is left? ____", "2 sign", "3", ["17 28 36"]],
  ["1) 5 +    = 12\n2) 3, 6,     , 12,     , 18\n3) 12 -    = 5\n4) 5 + ? = 12", "1 gap, 2 gap, 3 gap, 4 gap", "1 2 3 4"],
  ["1) 1, 2, 3, ..., 10 ____\n2) What is 5 + 3 = ?", "1 sign", "1 2"],
  [
    "1. What is mass? ____\n# Procedure\n1. Find the mass of each object on the balance.\n2. Fill the graduated cylinder with 50 mL of water.\n3. Label two cups A and B.",
    "3 no-box, 5 no-box",
    "1",
  ],
  ["Subtract. Show your work.\n1) 45 - 17\n2) 62 - 28", "", "2 3", ["1) 45 minus 17", "2) 62 minus 28"]],
  ["Pages:\n12 - 15\n1. What is iron? ____", "2 sign", "3"],
  ["1) 20 - 18 - 16 - ____ - 12 - ____\n2) 9 - 6 - 3 = ____", "", "1 1 2", ["1) 20 - 18 - 16 - - 12 -"]],
  ["3 – 2 – 1 Exit Ticket\n1. What is iron? ____", "", "2", ["3 – 2 – 1 Exit Ticket"]],
  ["Write the past tense.\ngo | \nrun | ", "", "2 2"],
  ["Write the definition.\nWord | Definition\nosmosis | ", "", "2"],
  ["How many are left?\n1. 8 apples, 3 eaten ____\n2. 9 birds, 4 fly away ____", "", "2 3"],
  ["Write <, > or =.\n1. ●●●●● ____ ●●\n2. ●● ____ ●●●", "2 sign, 2 sign, 3 sign, 3 sign", "2 3"],
  ["★★★ Bonus ★★★\n1. What is iron? ____", "", "2"],
  ["1. What is a river?          2. What is a lake?\n3. What is a delta?", "", "1 1 2"],
  ["1) 7 × 8\t2) 6 × 9\n3) 3 × 4\t4) 2 × 9", "", "1 1 2 2"],
  [
    "Read pages 4 to 9.\nObservations:\n\n\n\n\n\n\n\n\n1. Name a river. ____\n2. Where does a river end? ____",
    "2 no-box",
    "3 4",
  ],
  ["# Find someone who…\nQuestion | Name\nhas a dog | ", "", "2"],
  ["!1. How many? 3 | 4 | 5 ____", "", "1"],
  ["!1. Does 3 | 12? Explain. ____", "1 sign", "1"],
  [
    "1. Is a river longer than a stream? ____\nRead the story on page 12. Write a paragraph about your own summer.\nLook at the map. List three rivers in Europe.",
    "",
    "1 2 3",
  ],
  ["Read page 12. What is a cell?\nWhat is a leaf? ____", "", "1 2"],
  ["Read page 12. Answer the questions.\nLook at the map. Show your work.\n1. What is a cell? ____", "", "3"],
  ["   12\n-   5\n_____", "2 sign", "3", ["5"]],
  ["1. 8  -  3  =  ____\n2. 8\t-\t3 = ____", "", "1 2", ["1. 8 minus 3 equals", "2. 8 minus 3 equals"]],
  [
    "1. (-5) - (+3) = ____\n2. 10 - (7) = ____\n3. 8–?=5",
    "3 gap",
    "1 2 3",
    ["1. (minus 5) minus ( plus 3) equals", "2. 10 minus (7) equals", "3. 8 minus? equals 5"],
  ],
  [
    "3. Which is larger, 5(3) or 3 × (4 + 1)? ____\n4. Compare 5(3) and 4(2) + 1. ____",
    "",
    "1 2",
    ["3. Which is larger, 5 times 3 or 3 times open paren 4 plus 1 close paren?", "4. Compare 5 times 3 and 4 times 2 plus 1."],
  ],
  ["1. Is 7 a prime number? ____\n# Part B\nEvaluate each expression.\n5(3) + 2\n3 × (4 + 1)\n2(8) + 7", "", "1 4 5 6"],
  [
    "1 - 7(2) = ____\n2 - 5(3) = ____\n3 - 2 × (4 + 1) = ____",
    "1 typed-math, 2 typed-math, 3 typed-math",
    "1 2 3",
    ["1 7 2 equals", "2 5 3 equals", "3 2 times 4 plus 1 equals"],
  ],
  [
    "1-8 + 3 = ____\n2-4 + 9 = ____\n3-7 + 6 = ____",
    "1 minus, 2 minus, 3 minus",
    "1 2 3",
    ["1 8 plus 3 equals", "2 4 plus 9 equals", "3 7 plus 6 equals"],
  ],
  ["2(1) Find 5 + 7. ____", "", "1", ["2(1) Find 5 plus 7."]],
  ["1. What is a sum? ____\nSolve for x.\nx + 5 = 12\n2x = 14\nx - 4 = 10", "3 no-box, 4 no-box, 5 no-box", "1"],
  ["1. What is a sum? ____\nFind the missing number.\n5 + ? = 12\n7 + ? = 9\n? + 4 = 10", "3 gap, 4 gap, 5 gap", "1 3 4 5"],
  ["1. What is a sum? ____\nSolve these problems.\n8 + 3\n9 + 4\n7 + 6", "", "1 3 4 5"],
  [
    "1. What is 4(6) - 1? ____\n2. 7(2) ____ 4(3)\n3. 2(4) + ____ = 15\n4. 3 · ? = 12",
    "4 sign, 4 gap",
    "1 2 3 4",
    ["1. What is 4 times 6 minus 1?", "2. 7 times 2 4 times 3", "3. 2 times 4 plus equals 15"],
  ],
  [
    "1. 4 = 90-100%\n2. A (90-100) = 4\n3. 3 = 7-8 correct\nDo problems 1-5 + 8.\nRead pages 3-5 + 7-9.\nSets: 3-4 × 8-10 ____\n10-15 min + 5 min break\n1914–1918 = ____ years",
    "",
    "1 2 3 6 8",
    [
      "1. 4 equals 90-100 percent",
      "2. A (90-100) equals 4",
      "3. 3 equals 7-8 correct",
      "Do problems 1-5 plus 8.",
      "Read pages 3-5 plus 7-9.",
      "Sets: 3-4 times 8-10",
      "10-15 min plus 5 min break",
      "1914–1918 equals years",
    ],
  ],
  ["Summarize the text in your own words.\n1. What is a river? ____", "1 no-box", "2"],
  ["Write a story about a dragon. Use complete sentences.\n1. What is a cell? ____", "1 no-box", "2"],
  [
    "1. What is a cell? ____\nUnscramble the word.\nPut the events in order.\nProvide two examples.\nRank these from best to worst.",
    "2 no-box, 4 no-box, 5 no-box",
    "1 3",
  ],
  ["Compare the fractions.\n1. 1/2 ____ 1/3\n2. 2/3 ____ 3/4", "", "2 3"],
  ["Directions: Answer in complete sentences.\nWho is the main character?\nWhere does the story take place?", "", "2 3"],
  ["Show all work. No calculators!\n# Part A\n1. What is 5 + 3? ____", "", "3"],
  [
    "# Quiz\n1. What is iron? ____\n*OR\n2. What is rust? ____\n*STOP\n*Room 12\n3. What is tin? ____",
    "3 fake-heading, 5 fake-heading, 6 fake-heading",
    "2 4 7",
    ["OR"],
  ],
  [
    "# The Road Not Taken\n*Robert Frost\nTwo roads diverged in a yellow wood,\n1. Who wrote it? ____",
    "2 fake-heading",
    "4",
    ["Robert Frost"],
  ],
  [
    "1. What is -5 - 8? ____\n2. What is 5 - -8? ____\n3. What is 5 - 2 - 8? ____\n4. What is 3 - 4 - 5? ____\n5. Is -5 - 8 the same as -5 + -8? ____\n6. Which is larger, x or -x? ____\n7. What is F - 32 if F = 50? ____",
    "1 sign, 2 sign, 3 sign, 4 sign, 5 sign, 6 sign, 7 sign",
    "1 2 3 4 5 6 7",
    [
      "1. What is minus 5 8?",
      "2. What is 5 minus 8?",
      "3. What is 5 2 8?",
      "4. What is 3 4 5?",
      "5. Is minus 5 8 the same as minus 5 plus minus 8?",
      "6. Which is larger, x or x?",
      "7. What is F 32 if F equals 50?",
    ],
  ],
  [
    "Evaluate.\n1. 3² - 2²\n2. .5 - .2\n3. 50¢ - 20¢\n4. y₂ - y₁",
    "",
    "2 3 4 5",
    ["1. 3 superscript 2 minus 2 superscript 2", "2. .5 minus .2", "3. 50¢ minus 20¢", "4. y subscript 2 minus y subscript 1"],
  ],
  ["Subtract.\n1. -5 - 8\n2. 9 - 4 - 2\n3. 5 - 8", "", "2 3 4", ["1. minus 5 minus 8", "2. 9 minus 4 minus 2", "3. 5 minus 8"]],
  [
    "Subtract.\n1. 1500 - 75\n2. 1200 - 1100\n3. 2000 - 1250\n4. 1800 - 25\n5. 900 - 45",
    "",
    "2 3 4 5 6",
    ["1. 1500 minus 75", "2. 1200 minus 1100", "3. 2000 minus 1250", "4. 1800 minus 25", "5. 900 minus 45"],
  ],
  [
    "1. If c = 3, what is 9-c? ____\n2. What is 8-a if a = 2? ____",
    "1 sign, 2 sign",
    "1 2",
    ["1. If c equals 3, what is 9 c?", "2. What is 8 a if a equals 2?"],
  ],
  ["The war lasted from 1914 - 1918 and 1861–65.\nDo problems 1-a and 2-b.\n1. What is iron? ____", "", "3"],
  [
    "1. 3 + 4 = 7 – T or F? ____\n2. 3 × 4 = ____ – 5 pts\n3. F = ma – a law of motion. What is a? ____\nStation 4 – 6 × 7 = ____",
    "",
    "1 2 3 4",
    [
      "1. 3 plus 4 equals 7 – T or F?",
      "2. 3 times 4 equals – 5 pts",
      "3. F equals ma – a law of motion. What is a?",
      "Station 4 – 6 times 7 equals",
    ],
  ],
  [
    "a - 5 + 5 = ____\nb - 6 + 2 = ____\nc - 4 × 2 = ____",
    "1 minus, 2 minus, 3 minus",
    "1 2 3",
    ["a 5 plus 5 equals", "b 6 plus 2 equals", "c 4 times 2 equals"],
  ],
  [
    "He won in 2004 – a leap year. Who was he? ____\nThere were 3 – a boy, a girl and a dog. ____\nIt costs $5 – a bargain!\nThe 1920s – a time of jazz.\nNa+ – a sodium ion\nBlend c – a – t.",
    "",
    "1 2",
    [
      "He won in 2004 – a leap year. Who was he?",
      "There were 3 – a boy, a girl and a dog.",
      "It costs $5 – a bargain!",
      "The 1920s – a time of jazz.",
      "Na plus – a sodium ion",
      "Blend c – a – t.",
    ],
  ],
  [
    "1. Is (2x)² the same as 2x²? ____\n2. Expand (x + 3)². ____\n3. What is 3(4)? ____\n4. What is 2 (3 + 4)? ____",
    "1 typed-math, 2 typed-math, 4 typed-math",
    "1 2 3 4",
    [
      "1. Is 2x superscript 2 the same as 2x superscript 2?",
      "2. Expand x plus 3 superscript 2.",
      "3. What is 3 times 4?",
      "4. What is 2 3 plus 4?",
    ],
  ],
  ["Evaluate.\n1. (-3)²\n2. -3²", "2 typed-math", "2 3", ["1. minus 3 superscript 2"]],
  ["Simplify.\n1. 2(5)(3)\n2. (4)(6)", "", "2 3", ["1. 2 times 5 times 3", "2. 4 times 6"]],
  [
    "Evaluate.\n1. 2(3 - 5)\n2. 3(4 - 1)\n3. 4(2 - 9)",
    "",
    "2 3 4",
    ["1. 2 times open paren 3 minus 5 close paren", "3. 4 times open paren 2 minus 9 close paren"],
  ],
  [
    "1. {2 + [3 × (4 - 1)]} ÷ 11 = ____",
    "",
    "1",
    ["1. open brace 2 plus open bracket 3 times open paren 4 minus 1 close paren close bracket close brace divided by 11 equals"],
  ],
  ["Evaluate each expression.\n1. 5!\n2. 7!\n3. 3! + 2", "2 sign, 3 sign, 4 sign", "2 3 4", ["1. 5", "2. 7"]],
  [
    "1. What is 5 ✕ 3? ____\n2. Angle A = 30º. What is angle B? ____\n3. What is 2³ · 2⁴? ____",
    "1 sign, 2 sign, 3 sign",
    "1 2 3",
    ["1. What is 5 3?", "2. Angle A equals 30. What is angle B?"],
  ],
  ["Name: ____ Room: ____\nRead chapter 4 tonight.", "no-place", "1 1"],
  ["Name: ____ Student ID: ____\nRead chapter 4 tonight.", "no-place", "1 1"],
  [
    "# Quiz\n*Don’t use a calculator\n1. What is iron? ____\n*You won't need a ruler\n2. What is tin? ____",
    "2 fake-heading, 4 fake-heading",
    "3 5",
    ["Don’t use a calculator", "You won't need a ruler"],
  ],
  [
    "Subtract.\n1. -5 - 8\n2. 9 - 4 - 2\n3. 5 - 8\n4. 10 - 8 - 6",
    "",
    "2 3 4 5",
    ["1. minus 5 minus 8", "2. 9 minus 4 minus 2", "3. 5 minus 8", "4. 10 minus 8 minus 6"],
  ],
  ["Subtract. Show your work.\n5 - 3\n6 - 2\n7 - 4", "", "2 3 4", ["5 minus 3", "6 minus 2", "7 minus 4"]],
  [
    "Find each difference.\n45 - 17 | 62 - 28\n90 - 41 | 53 - 26",
    "no-place",
    "",
    [
      "table with 2 rows and 2 columns row 1, column 1, 45 minus 17, column 2, 62 minus 28 row 2, 45 minus 17, column 1, 90 minus 41, 62 minus 28, column 2, 53 minus 26",
    ],
  ],
  ["Calculate the totals on these pages:\n12 - 15\n1. What is iron? ____", "2 sign", "1 3"],
  ["Evaluate each expression.\n5(3) + 2\n3 × (4 + 1)\n2(8) + 7", "", "2 3 4"],
  [
    "# Ratios\nWrite each ratio in simplest form.\n1. 12:16 ____\n2. 8:20 ____\n3. What is the ratio of boys : girls? ____",
    "5 sign",
    "3 4 5",
    ["1. 12 ratio 16", "2. 8 ratio 20", "3. What is the ratio of boys girls?"],
  ],
  [
    "Which ratio is equivalent to 3:4?\na) 6:8\nb) 9:16",
    "",
    "3",
    ["Which ratio is equivalent to 3 ratio 4?", "a) 6 ratio 8", "b) 9 ratio 16"],
  ],
  [
    "Mix raisins and nuts 2:1. How many cups of nuts do you need? ____\nScale: 1 cm : 5 km",
    "1 sign",
    "1",
    ["Scale: 1 cm ratio 5 km"],
  ],
  [
    "# Analogies\n1. puppy : dog :: kitten : ____\n2. hot:cold::up:____\n3. Glove : hand = sock : ____",
    "4 sign",
    "2 3 4",
    ["1. puppy is to dog as kitten is to", "2. hot is to cold as up is to"],
  ],
  [
    "# Long Division\nDivide.\n1. 4)128\n2. 12)144\n3. 7 ) 84",
    "",
    "3 4 5",
    ["1. 128 divide by 4", "2. 144 divide by 12", "3. 84 divide by 7"],
  ],
  [
    "Math Facts\n6)72 ____\n8)56 ____\n9)81 ____\na) 5)65 b) 3)27",
    "",
    "2 3 4",
    ["72 divide by 6", "56 divide by 8", "81 divide by 9", "a) 65 divide by 5 b) 27 divide by 3"],
  ],
  ["Round each number to the nearest ten.\n1)45 ____\n2)67 ____\n3)81 ____", "", "2 3 4", ["1)45", "2)67", "3)81"]],
  [
    "1. What is the charge of Na+ and Cl-? ____\n2. Did you get an A+ or a B-? ____\n3. Is OH- an ion? ____",
    "",
    "1 2 3",
    ["1. What is the charge of Na plus and Cl minus?", "2. Did you get an A plus or a B-?", "3. Is OH minus an ion?"],
  ],
  [
    "1. Is 0.333... (a third) more than 0.3? ____\n2. What is 1 + 2 + 3 + ... + 100? ____\n3. What comes next? 2, 4, 6, ... ____\n4. Wait... what? ____",
    "1 sign, 2 sign",
    "1 2 3 4",
  ],
  [
    "1. puppy : dog :: kitten :\na) cat\nb) cow\nc) owl\n2. Show that 1 + 3 + 5 + ... + (2n - 1) = n^2. ____",
    "5 typed-math, 5 sign",
    "4 5",
    ["1. puppy is to dog as kitten is to"],
  ],
  ["What time is it?\n1. ____ : ____\n2. 3 : ____\n3. 10 : 30 ____", "", "2 2 3 4"],
  // Words that only the space between them keeps apart.
  [
    "# Forces\nWord bank: humble   net force   radiant\nAcceleration\tnet force\tvelocity\n1. ____ is a push or a pull.",
    "",
    "4",
    ["Word bank: humble, net force, radiant", "Acceleration, net force, velocity"],
  ],
  [
    "Match each unit with what it measures.\n____ 1. newton\tA. unit of mass\n____ 2. kilogram\tB. unit of force\nC. unit of speed\n3. What is a newton?",
    "",
    "2 3 5",
    ["1. newton", "2. kilogram A. unit of mass B. unit of force", "C. unit of speed"],
  ],
  [
    "Match.\n1. evaporation     a) water turns to gas\n2. freezing     b) water turns to ice",
    "",
    "2 3",
    ["1. evaporation", "2. freezing a) water turns to gas b) water turns to ice"],
  ],
  [
    "1. What is iron?   a. metal   b. gas   c. wood\n2. What is ice?\na. a metal\tc. a gas\nb. a wood\td. a solid\n3. Type X next to each mammal.\n____   a. cat\n____   b. dog",
    "",
    "1 4 6 7",
    ["1. What is iron? a. metal b. gas c. wood", "a. a metal c. a gas", "a. cat"],
  ],
  [
    "Name          Date          Period\n1. She was very   very   tired. Why?\na) cat   b) dog   c) bird\nx = 5   y = 3   z = 2\nMitosis   Meiosis",
    "",
    "3",
    ["1. She was very very tired. Why?", "Mitosis Meiosis"],
  ],
  // The answers are no questions, and a rule for a whole part is none either.
  ["1) x + 2 = 5 ____\n2) x + 1 = 5 ____\nANSWER KEY 1) 3   2) 4", "3 answer-key", "1 2"],
  ["1. What is iron?\n2. What is oak?\nAnswers\n1. a metal\n2. a tree\nPart B\n3. What is ice?", "3 answer-key", "1 2 7"],
  ["# Quiz\nDirections: Pick the best answer.\nPart 1: Cells\n1. What is a cell?", "", "4"],
  // Names of what to label have places of their own.
  [
    "1. Label the parts of the plant.\nA: ____ B: ____ C: ____\n2. Label the parts of the cell.\n1. ____\n2. ____\n3. Label parts A and B.",
    "6 needs-pen",
    "2 2 2 4 5 6",
  ],
  ["1. Look at the picture above. Who is it?\n2. Which clock shows 3:15?", "1 needs-position, 2 needs-position", "1 2"],
  [
    "Period 1: 8:00 - 8:50\nLunch : 11:30\nFinal score 4 : 1\nRead Matthew 5:3-10.\nRatio: a comparison\n1. Which period starts at 8:55? ____",
    "",
    "6",
  ],
];

/** The words of a line, with a real tab for each tab. */
const words = (text: string, look?: string) =>
  text
    .split("\t")
    .map((piece) => run(piece, look))
    .join("<w:r><w:tab/></w:r>");
const isRow = (line: string) => line.includes(" | ") && !line.startsWith("!");
function bodyOf(sheet: string) {
  const rows: string[] = [];
  return sheet
    .split("\n")
    .map((line, i, all) => {
      if (isRow(line)) {
        rows.push(
          `<w:tr>${line
            .split(" | ")
            .map((cell) => `<w:tc>${p(cell && words(cell))}</w:tc>`)
            .join("")}</w:tr>`,
        );
        return isRow(all[i + 1] ?? "") ? "" : `<w:tbl>${rows.splice(0).join("")}</w:tbl>`;
      }
      if (line.startsWith("# ")) return p(words(line.slice(2)), '<w:pStyle w:val="Heading1"/>');
      return line.startsWith("*") ? p(words(line.slice(1), "<w:b/>")) : p(words(line.replace(/^!/, "")));
    })
    .join("");
}
/** Every box in a line or in the cells of a table. */
const boxesIn = (thing: object, boxes: Map<object, Box[]>): Box[] => [
  ...(boxes.get(thing) ?? []),
  ...Object.values(thing).flatMap((inner) => (inner && typeof inner === "object" ? boxesIn(inner, boxes) : [])),
];

test("what is still missing after the one press, which lines have a box, and what is heard", () => {
  for (const [text, missing, places, heard] of SHEETS) {
    const worksheet = readDocx(makeDocx(bodyOf(text)), DOMParser as never);
    const press = groupsOf(worksheet, boxesOf(worksheet.blocks)).sure.flatMap(({ spots }) =>
      spots.flatMap(({ path, problem, fix }) => (fix ? [{ path, problem, fix }] : [])),
    );
    const sheet = withSteps(worksheet, press);
    const boxes = boxesOf(sheet.blocks);
    assert.deepEqual(
      [
        missingIn(sheet, review(sheet), press)
          .missing.map(({ line, problem }) => (line < 0 ? problem.code : `${line + 1} ${problem.code}`))
          .join(", "),
        sheet.blocks.flatMap((block, i) => boxesIn(block, boxes).map(() => i + 1)).join(" "),
        heard && sheet.blocks.map((block) => say(block).replace(/\s+/g, " ").trim()).filter((line) => heard.includes(line)),
      ],
      [missing, places, heard],
      text,
    );
  }
});
