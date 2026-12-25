import type { Box } from './boxes.ts';

/** What a Word file becomes once it is read. Shared by the engine, the page and the export. */
export interface Worksheet {
  lang: string;
  blocks: Block[];
  /** Text in the page body that could not be read. Shown to the teacher, never dropped quietly. */
  lost: string[];
  /** Text outside the page body: [where, text]. */
  elsewhere: [where: string, text: string][];
  /** What the Word copy still holds and the page does not show. Missing when it holds neither. */
  keeps?: ('comments' | 'tracked changes')[];
}

export type Hue = 'red' | 'orange' | 'brown' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'grey';

export type Part =
  /**
   * `colour` and `mark` are the text and highlight colours the teacher gave these words. `line` is an underline, `struck` a line
   * through them.
   */
  | {
      type: 'text';
      text: string;
      bold?: boolean;
      italic?: boolean;
      struck?: boolean;
      script?: 'sup' | 'sub';
      line?: boolean;
      href?: string;
      colour?: Hue;
      mark?: Hue;
    }
  /**
   * `raw` is what stood in the file: ruled lines under each other are one blank, with a line of `raw` for each. `n` is different
   * for every blank and never changes. `added` is room without a line in the file, as after "Teacher:". `large`: the teacher
   * wants room for more than a line there.
   */
  | { type: 'blank'; raw: string; n: number; added?: true; large?: boolean }
  /**
   * `id` is different for every picture and equation of a paragraph. It stays the same when a fix moves the parts of a line
   * around.
   */
  | { type: 'math'; id?: number; mathml: string; problems: string[] }
  | {
      type: 'image';
      id?: number;
      alt: string;
      name: string;
      src: string | null;
      inches?: [wide: number, high: number];
      ole?: string;
      href?: string;
      decorative: boolean;
      /** The teacher described it, so it is not asked about again. */
      checked?: true;
      /**
       * Shares of the picture that Word hides at each edge. It is not shown until they are cut off, because they may hold the
       * answers.
       */
      crop?: [left: number, top: number, right: number, bottom: number];
    };

export type Picture = Extract<Part, { type: 'image' }>;

export interface ListInfo {
  level: number;
  format: string;
  number?: number;
  text: string;
}

export interface TextBlock {
  kind: 'heading' | 'paragraph' | 'list item' | 'equation' | 'picture';
  level: number;
  list: ListInfo | null;
  parts: Part[];
  title: boolean;
  /** It sat in a floating text box. */
  box?: true;
  /** How many empty lines stand right under it on the paper: room to write with a pen. */
  space?: number;
  /** Lines of answer space the student gets after this block. 0 or missing means none. */
  answer?: 0 | 1 | 3 | null; // null: the teacher said "No boxes here", so its blanks get none either
  /** What the teacher said the lines a), b), c) under this question are. */
  letters?: Letters;
  /** A number that does the work of a letter: "(1) oxygen" under "3. Which gas is it?" */
  sub?: true;
  /** The title of a part of the sheet, with a number: "II. Short answer" */
  part?: true;
  /**
   * It asked for something and had no place to answer when the file was read: "Draw an array." It still does as "Type how an
   * array looks."
   */
  asks?: true;
  /** The teacher left "Answers" as it is, so the student gets that part, and boxes in it. */
  forAll?: true;
  /** What the words above it were about when the file was read. It tells what its "12:16", its "8 : 15" or its "4)128" is. */
  about?: About;
}

export type About = 'ratios' | 'clocks' | 'division';

/** Lines a), b), c) under a question: choices share one answer box, parts get one each. */
export type Letters = 'choices' | 'parts';

export interface TableBlock {
  kind: 'table';
  header: boolean;
  /** The row that names the columns, when it is not the first one. */
  names?: number;
  merged: boolean;
  rows: Block[][][];
  /** How many columns and rows each cell covers, same order as rows. 0 rows: it belongs to the joined cell above. */
  spans?: [wide: number, high: number][][];
  /** All its cells are empty, and so many of them are shaded: a drawing, as of 3/4, and no place to write. */
  shaded?: number;
  box?: true;
  /** The teacher said that no box is missing in it, or with null that there are "No boxes here" at all. */
  answer?: 0 | null;
}

export type Block = TextBlock | TableBlock;

export type ProblemCode =
  | 'no-box'
  | 'no-place' // only web/lib/missing.ts finds these two
  | 'blank'
  | 'fake-heading'
  | 'picture-no-description'
  | 'equation-picture'
  | 'equation-unsure'
  | 'typed-math'
  | 'needs-colour'
  | 'needs-position'
  | 'needs-look'
  | 'needs-pen'
  | 'table-no-header'
  | 'table-merged'
  | 'text-box'
  | 'choices-or-parts'
  | 'sign'
  | 'gap'
  | 'spaced'
  | 'minus'
  | 'ratio'
  | 'link'
  | 'answer-key'
  | 'not-read'
  | 'outside-page';

export interface Problem {
  code: ProblemCode;
  /** One plain sentence for a teacher who has never used a screen reader. */
  why: string;
  /** Which part of the block it is about, when it is about one part. */
  part?: number;
  /** The `id` of that part. 'minus' and 'ratio': how many dashes or colons stand before it on the line. */
  id?: number;
  /** Where it is, for problems inside a table cell. Defaults to the block itself. */
  at?: Path;
  /**
   * 'typed-math': the exact words the 'equation' fix replaces. 'needs-colour', 'needs-position' and 'needs-look': the words that
   * need sight. 'needs-pen': the words that need a pen. 'sign', 'minus' and 'ratio': the sign, or the words between two of them.
   * 'link': its words. 'gap': the words the gaps stand in.
   */
  found?: string;
  /** 'typed-math', 'sign', 'minus' and 'ratio': how far into its part they start. */
  from?: number;
  /** How many problems with the same words come before it on its line. Missing for the first one. */
  nth?: number;
  /**
   * 'sign': the words with their signs said in full, for a 'reword' of `part`. The likeliest meaning comes first. 'spaced': the
   * row of words with commas.
   */
  ready?: { means: string; line: string }[];
  /**
   * 'sign': nobody could have meant anything but the first of them, as with "puppy : dog :: kitten : ____" and "1. 4)128".
   * 'spaced': a row of words, or two columns that can be put under each other.
   */
  sure?: 'analogy' | 'division' | 'list' | 'columns';
  /** 'spaced': how many lines the two columns have. */
  rows?: number;
  /** 'gap': the same line with a blank for every gap, for the fix of that name. */
  blanks?: [part: number, text: string][];
  /** 'fake-heading': the level to suggest. */
  suggest?: number;
  /** 'choices-or-parts': the lines it is about, as in "a) to d)", and what they are taken for until the teacher says. */
  letters?: { range: string; guess: Letters };
}

/** [block] at the top level, or [block, row, column, block] inside a table cell. */
export type Path = number[];

/** A piece of what is heard for one block. All the texts of a block, joined, are what is said. A new line starts with "\n". */
export interface Sound {
  /** What is said here. Empty when nothing is. */
  text: string;
  /** Where in the block it comes from: which part. Missing for what the voice adds by itself ("heading level 2"). */
  part?: number;
  /** Which letters of that part, when it is a part with words. A blank, an equation and a picture are always whole. */
  from?: number;
  to?: number;
  /**
   * For something inside a table: the way to it from the table, as [row, column, block]. An empty cell has no block, so only
   * [row, column].
   */
  at?: Path;
  /** It stands in the file, and nobody hears it. */
  silent?: true;
  /** The answer box that stands here on the student page. */
  box?: Box;
}

export type Fix =
  | { kind: 'heading'; level: number }
  | { kind: 'header-row'; row?: number }
  | { kind: 'describe'; part: number; text: string }
  | { kind: 'decorative'; part: number }
  /** `found` and `from` say which words, when more than one piece of math is typed in the same part. */
  | { kind: 'equation'; part: number; mathml: string; found?: string; from?: number }
  | { kind: 'reword'; part: number; text: string }
  /** A 'reword' of every part of the line that has a gap, in one. */
  | { kind: 'blanks'; blanks: [part: number, text: string][] }
  /** The dash that stands so far into the part becomes the real minus sign. */
  | { kind: 'minus'; part: number; from: number }
  /** The colon that stands there becomes the real ratio sign, which looks the same and is said. */
  | { kind: 'ratio'; part: number; from: number }
  /** This line and the ones after it are two columns. What stands on the right goes under the last one. */
  | { kind: 'columns' }
  | { kind: 'letters'; are: Letters }
  /** null takes out every box of the block, also the ones of its blanks or empty cells. */
  | { kind: 'answer-space'; lines: 0 | 1 | 3 | null };
