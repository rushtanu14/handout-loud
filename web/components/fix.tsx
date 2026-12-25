// The forms, one for each kind of spot: what the student hears, and the way to mend it.
import { WarningIcon } from "@phosphor-icons/react";
import { lazy, type ReactNode, Suspense, useEffect, useId, useRef, useState } from "react";
import { ownWords, say } from "../../core/listen.ts";
import { clip, flatText, NotReadable, wordsAround } from "../../core/text.ts";
import type { Block, Fix, Part, Picture as PicturePart, Problem, ProblemCode, TableBlock, TextBlock } from "../../core/types.ts";
import type { Written } from "@/components/equation-field";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useReady } from "@/lib/motion";

const EquationField = lazy(() => import("@/components/equation-field").then((part) => ({ default: part.EquationField })));

/** What to ask for when a line needs new words. */
const ASK: Partial<Record<ProblemCode, string>> = {
  "needs-colour": "Say it without color",
  "needs-position": "Say it without pointing at the page",
  "needs-look": "Say it without relying on how the words look",
  "needs-pen": "Say what to type instead",
  sign: "Say the sign in words",
  spaced: "Put a comma between them",
};

/** What to do in Word where this page has no form for it. */
const ADVICE: Partial<Record<ProblemCode, string>> = {
  "needs-colour": "Describe the shading in a line above the table",
  "table-merged": "If you can, split the joined cells",
  "text-box": "Check that the words make sense at this point. If they do not, move them out of the box",
  "not-read": "If the student needs it, write it out on a line of the page",
  "outside-page": "If the student needs it, move it to a line of the page itself",
  link: "If that is not right, change the link",
  "answer-key": "If the student should not have it, take it out",
  spaced: "Put the right side under the left side",
};

const LEVELS = ["the title", "a main part", "inside a part", "", "", ""];

/** What was typed into a spot that is not used yet. It is kept while the spot is closed. */
export interface Draft {
  text: string;
  /** It describes the picture, where the question was whether the picture is an equation. */
  describing?: boolean;
}

interface FormProps {
  /** Missing for what is in no line, such as the header of the file. */
  block?: Block;
  problem: Problem;
  /** The question to think of while a picture is described. */
  asked?: string;
  draft?: Draft;
  onDraft: (draft: Draft) => void;
  onFix: (fix: Fix) => void;
  onLeave: () => void;
}

/** One spot, open: what the student hears, then the way to mend it, with the cursor already there. */
export function FixForm(props: FormProps) {
  const { block, problem, draft } = props;
  const [describing, setDescribing] = useState(!!draft?.describing);
  const advice = useId();
  if (problem.code === "fake-heading") return <Heading {...props} />;
  if (problem.code === "table-no-header") return <Columns {...props} />;
  if (problem.code === "choices-or-parts") return <ChoicesOrParts {...props} />;
  if (problem.code === "gap") return <Gap {...props} />;
  if (problem.sure === "columns")
    return (
      <Form {...props} action="Left side first, then the right" onSubmit={() => props.onFix({ kind: "columns" })}>
        {() => null}
      </Form>
    );
  if (problem.code in ASK && block?.kind !== "table" && !(problem.code === "spaced" && !problem.ready))
    return <Reword {...props} />;
  if (problem.code === "picture-no-description" || describing)
    return <Describe {...props} draft={draft?.describing ? draft : undefined} />;
  if (problem.code === "equation-picture")
    return <Equation {...props} typed={[]} other={<Button onClick={() => setDescribing(true)}>It is not an equation</Button>} />;
  if (problem.code === "typed-math") return <Equation {...props} typed={(block as TextBlock).parts} />;
  if (problem.code === "equation-unsure") return <Equation {...props} typed={[]} />;
  if (problem.code === "minus" || problem.code === "ratio") {
    const kind = problem.code;
    return (
      <Form
        {...props}
        action={`Make it a ${kind} sign`}
        onSubmit={() => props.onFix({ kind, part: problem.part!, from: problem.from! })}
      >
        {() => null}
      </Form>
    );
  }
  return (
    <Form {...props} asks={advice}>
      {() => (
        <p id={advice} className="text-lg">
          {ADVICE[problem.code]} in Word and save. Then open the file again from the start page. Your other fixes are put back.
        </p>
      )}
    </Form>
  );
}

interface FrameProps extends Pick<FormProps, "problem"> {
  /** The fields. They get the id of the text that says what is wrong, if anything is. */
  children: (wrong?: string) => ReactNode;
  action?: string;
  other?: ReactNode;
  /** The id of the question or the advice, read out with the button when that is what gets the focus. */
  asks?: string;
  /** Gives back what is wrong, if anything. */
  onSubmit?: () => string | void;
  /** Missing where one of the answers is to leave it as it is. */
  onLeave?: () => void;
}

/** The shared frame: the reason, the fields, what is wrong, the buttons. */
function Form({ problem, children, action, other, asks = "", onSubmit, onLeave }: FrameProps) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<string>();
  const ready = useReady(wrong);
  useEffect(() => {
    const first = form.current!.querySelector<HTMLElement>("textarea, [type=submit], [data-leave]");
    if (first && !form.current!.querySelector("[data-equation]")) first.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    // It pushes the buttons down, so they come into view as well. In a low window it comes last, and counts.
    if (wrong)
      for (const part of [form.current!.lastElementChild!, form.current!.querySelector("[role=alert]")!])
        part.scrollIntoView({ block: "nearest" });
  }, [wrong]);
  return (
    <form
      ref={form}
      aria-labelledby={id}
      className="grid max-w-[62ch] grid-cols-[minmax(0,1fr)] gap-4"
      onInput={() => setWrong(undefined)}
      onSubmit={(event) => {
        event.preventDefault();
        const reason = onSubmit?.() || undefined;
        setWrong(reason);
        if (reason) form.current!.querySelector<HTMLElement>("textarea, input, math-field")!.focus();
      }}
    >
      <p id={id} className="text-lg">
        {problem.why}
      </p>
      {children(wrong && `${id}wrong`)}
      {wrong && (
        <p id={`${id}wrong`} role="alert" className="flex items-start gap-2 text-lg font-medium text-destructive">
          <WarningIcon weight="bold" aria-hidden className="mt-1 size-5 shrink-0" />
          {wrong}
        </p>
      )}
      {/* What is wrong moves them, so another one can come up under the pointer. */}
      <div className={`flex flex-wrap gap-x-5 gap-y-3 ${wrong && !ready ? "pointer-events-none" : ""}`}>
        {action && (
          <Button type="submit" variant="primary" className="max-w-full whitespace-normal" aria-describedby={`${id} ${asks}`}>
            {action}
          </Button>
        )}
        {other}
        {onLeave && (
          <Button
            data-leave
            variant={action ? "link" : "primary"}
            aria-describedby={action ? undefined : `${id} ${asks}`}
            onClick={onLeave}
          >
            Leave it as it is
          </Button>
        )}
      </div>
    </form>
  );
}

function Heading({ problem, onFix, onLeave }: FormProps) {
  const [level, setLevel] = useState(problem.suggest ?? 2);
  return (
    <Form
      problem={problem}
      action={`Make it a level ${level} heading`}
      onSubmit={() => onFix({ kind: "heading", level })}
      onLeave={onLeave}
    >
      {() => (
        <label className="flex flex-wrap items-center gap-3 text-lg font-semibold">
          Heading level
          <Select value={level} onChange={(event) => setLevel(Number(event.target.value))}>
            {LEVELS.map((meaning, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
                {meaning && `, ${meaning}`}
              </option>
            ))}
          </Select>
        </label>
      )}
    </Form>
  );
}

function Columns({ block, problem, onFix, onLeave }: FormProps) {
  const { rows, names = 0 } = block as TableBlock;
  const [row, setRow] = useState(names);
  const asks = useId();
  return (
    <Form
      problem={problem}
      asks={asks}
      action="Use these column names"
      onSubmit={() => onFix({ kind: "header-row", row })}
      onLeave={onLeave}
    >
      {() => (
        <label id={asks} className="flex flex-col items-start gap-2 text-lg font-semibold">
          Which row names the columns?
          <Select value={row} onChange={(event) => setRow(Number(event.target.value))}>
            {rows.slice(0, -1).map((cells, i) => (
              <option key={i} value={i}>
                {`Row ${i + 1}: ${clip(cells.map((cell) => cell.map((inner) => say(inner)).join(" ") || "an empty cell").join(", "), 12)}`}
              </option>
            ))}
          </Select>
        </label>
      )}
    </Form>
  );
}

const LETTERS = { choices: "Choices, one box", parts: "Parts, a box for each" };

function ChoicesOrParts({ problem, onFix }: FormProps) {
  const { range, guess } = problem.letters!;
  const other = guess === "choices" ? "parts" : "choices";
  const asks = useId();
  return (
    <Form
      problem={problem}
      asks={asks}
      action={LETTERS[guess]}
      other={<Button onClick={() => onFix({ kind: "letters", are: other })}>{LETTERS[other]}</Button>}
      onSubmit={() => onFix({ kind: "letters", are: guess })}
    >
      {() => (
        <p id={asks} className="text-lg font-semibold">
          Are {range} choices, or parts to answer one by one?
        </p>
      )}
    </Form>
  );
}

function Gap({ problem, onFix, onLeave }: FormProps) {
  const asks = useId();
  return (
    <Form
      problem={problem}
      asks={asks}
      action="Yes, a blank"
      other={<Button onClick={onLeave}>No, nothing</Button>}
      onSubmit={() => onFix({ kind: "blanks", blanks: problem.blanks! })}
    >
      {() => (
        <p id={asks} className="text-lg font-semibold">
          Is this a place to write?
        </p>
      )}
    </Form>
  );
}

function Describe({ block, problem, asked, draft, onDraft, onFix, onLeave }: FormProps) {
  const id = useId();
  const part = problem.part!;
  const [text, setText] = useState(() => draft?.text ?? ownWords(((block as TextBlock).parts[part] as PicturePart).alt));
  return (
    <Form
      problem={problem}
      action="Use this description"
      other={<Button onClick={() => onFix({ kind: "decorative", part })}>It is only decoration</Button>}
      onSubmit={() => (text.trim() ? onFix({ kind: "describe", part, text }) : "Type what the picture shows first.")}
      onLeave={onLeave}
    >
      {(wrong) => (
        <>
          <Picture block={block} part={part} />
          {asked && (
            <p id={`${id}asked`} className="text-lg">
              <strong className="block font-semibold">The question next to it</strong>
              {clip(asked, 40)}
            </p>
          )}
          <div>
            <label className="block text-lg font-semibold">
              What does the picture show?
              <Textarea
                value={text}
                aria-invalid={!!wrong}
                aria-describedby={`${asked ? `${id}asked ` : ""}${id} ${wrong ?? ""}`}
                className="mt-2 font-normal"
                onChange={({ target }) => {
                  setText(target.value);
                  onDraft({ text: target.value, describing: true });
                }}
              />
            </label>
            <p id={id} className="mt-2 text-base text-muted-foreground">
              Say what the picture shows, not the answer. Labels, units and values help.
            </p>
          </div>
        </>
      )}
    </Form>
  );
}

function Reword({ block, problem, draft, onDraft, onFix, onLeave }: FormProps) {
  const { parts } = block as TextBlock;
  /** The words that can be changed. The spaces around them stay, because a blank may come right after. */
  const [, before, words, after] = /^(\s*)([^]*?)(\s*)$/.exec(flatText(parts.slice(...wordsAround(parts, problem.part!))))!;
  const [first, second] = problem.ready ?? [];
  const [text, setText] = useState(() => draft?.text ?? first?.line ?? words);
  const field = useRef<HTMLTextAreaElement>(null);
  const found = problem.found!;
  useEffect(() => {
    const at = first ? -1 : text.indexOf(found); // in a ready line the sign is in words, and another one like it may be fine
    if (at >= 0) field.current!.setSelectionRange(at, at + found.length);
  }, []);
  const write = (text: string) => {
    setText(text);
    onDraft({ text });
  };
  return (
    <Form
      problem={problem}
      action="Use these words"
      other={
        second && (
          <Button
            className="max-w-full whitespace-normal"
            onClick={() => {
              write((text === second.line ? first : second).line);
              field.current!.focus();
            }}
          >
            {`Here it means "${clip((text === second.line ? first : second).means)}"`}
          </Button>
        )
      }
      onSubmit={() => {
        if (!text.trim()) return "Type the new words first.";
        if (text.split(found).length >= words.split(found).length)
          return `The line still says "${found}". Change those words, or leave the line as it is.`;
        onFix({ kind: "reword", part: problem.part!, text: before + text.trim() + after });
      }}
      onLeave={onLeave}
    >
      {(wrong) => (
        <label className="block text-lg font-semibold">
          {ASK[problem.code]}
          <Textarea
            ref={field}
            value={text}
            aria-invalid={!!wrong}
            aria-describedby={wrong}
            className="mt-2 min-h-11 font-normal"
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault(); // it is one line of the worksheet, so there is no new line to start
              event.currentTarget.form!.requestSubmit();
            }}
            onChange={({ target }) => write(target.value)}
          />
        </label>
      )}
    </Form>
  );
}

function Equation({
  block,
  problem,
  typed,
  other,
  draft,
  onDraft,
  onFix,
  onLeave,
}: FormProps & { typed: Part[]; other?: ReactNode }) {
  const id = useId();
  const field = useRef<Written>(null);
  return (
    <Form
      problem={problem}
      action="Use this equation"
      other={other}
      onSubmit={() => {
        try {
          onFix({
            kind: "equation",
            part: problem.part!,
            mathml: field.current?.mathml() ?? "",
            found: problem.found,
            from: problem.from,
          });
        } catch (reason) {
          if (!(reason instanceof NotReadable)) throw reason;
          return reason.message;
        }
      }}
      onLeave={onLeave}
    >
      {(wrong) => (
        <>
          {problem.code === "equation-picture" && <Picture block={block} part={problem.part!} />}
          <div data-equation>
            <p id={id} className="mb-2 text-lg font-semibold">
              {problem.code === "equation-picture" ? "If it is an equation, type it here" : "Type it as an equation"}
            </p>
            <Suspense fallback={<p className="min-h-58 text-lg @lg:min-h-45">Getting the formula field.</p>}>
              <EquationField
                ref={field}
                typed={typed}
                problem={problem}
                draft={draft?.text}
                describedBy={`${id} ${wrong ?? ""}`}
                invalid={!!wrong}
                onWrite={(text) => onDraft({ text })}
              />
            </Suspense>
          </div>
        </>
      )}
    </Form>
  );
}

function Picture({ block, part }: { block?: Block; part: number }) {
  const picture = (block as TextBlock).parts[part];
  if (picture.type !== "image") return null;
  if (!picture.src)
    return (
      <p className="text-lg">This kind of picture cannot be shown here or on the student page. Look for it in your Word file.</p>
    );
  const [wide, high] = picture.inches ?? [];
  return (
    <img
      src={picture.src}
      alt="The picture from the worksheet"
      style={high ? { height: `${high}in`, aspectRatio: `${wide} / ${high}` } : undefined} // its place is kept while it loads, so the buttons stay in view
      className="max-h-[clamp(8rem,100vh-36rem,14rem)] min-h-20 max-w-full justify-self-start bg-[#fff] object-contain forced-color-adjust-none shadow-paper"
    />
  );
}
