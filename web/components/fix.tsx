import { WarningIcon } from "@phosphor-icons/react";
import { lazy, type ReactNode, Suspense, useEffect, useId, useRef, useState } from "react";
import { ownWords, say } from "../../core/listen.ts";
import { clip, flatText, NotReadable, wordsAround } from "../../core/text.ts";
import type { Block, Fix, Part, Picture as PicturePart, Problem, ProblemCode, TableBlock, TextBlock } from "../../core/types.ts";
import type { Written } from "@/components/equation-field";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const EquationField = lazy(() => import("@/components/equation-field").then((part) => ({ default: part.EquationField })));

/** What each spot is called before it is opened. */
export const SPOT: Record<Exclude<ProblemCode, "blank" | "not-read" | "outside-page">, string> = {
  "fake-heading": "Only looks like a heading",
  "picture-no-description": "Picture with no description",
  "equation-picture": "Maybe a picture of an equation",
  "equation-unsure": "Equation that may be heard wrong",
  "typed-math": "Math typed as plain text",
  "needs-colour": "Needs color to follow",
  "needs-position": "Points to a place on the page",
  "needs-look": "Only works by eye",
  "needs-pen": "Needs a pen",
  "table-no-header": "Table with no column names",
  "table-merged": "Joined cells",
  "text-box": "Floating text box",
  "choices-or-parts": "Choices or parts?",
  sign: "Sign that is not said",
};

/** What to ask for when a line needs new words. */
const ASK: Partial<Record<ProblemCode, string>> = {
  "needs-colour": "Say it without color",
  "needs-position": "Say it without pointing at the page",
  "needs-look": "Say it without relying on how the words look",
  "needs-pen": "Say what to type instead",
  sign: "Say the sign in words",
};

const LEVELS = ["the title", "a main part", "inside a part", "", "", ""];

/** What was typed into a spot that is not used yet. It is kept while the spot is closed. */
export interface Draft {
  text: string;
  /** It describes the picture, where the question was whether the picture is an equation. */
  describing?: boolean;
}

interface FormProps {
  block: Block;
  problem: Problem;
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
  if (problem.code in ASK) return <Reword {...props} />;
  if (problem.code === "picture-no-description" || describing) return <Describe {...props} draft={draft?.describing ? draft : undefined} />;
  if (problem.code === "equation-picture") return <Equation {...props} typed={[]} other={<Button onClick={() => setDescribing(true)}>It is not an equation</Button>} />;
  if (problem.code === "typed-math") return <Equation {...props} typed={(block as TextBlock).parts} />;
  if (problem.code === "equation-unsure") return <Equation {...props} typed={[]} />;
  return (
    <Form {...props} asks={advice}>
      {() => (
        <p id={advice} className="text-lg">
          {problem.code === "table-merged" ? "If you can, split the joined cells" : "Check that the words make sense at this point. If they do not, move them out of the box"} in Word and save. Then open the file again from the start page. Your other
          fixes are put back.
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
  useEffect(() => {
    const first = form.current!.querySelector<HTMLElement>("textarea, [type=submit], [data-leave]");
    if (first && !form.current!.querySelector("[data-equation]")) first.focus({ preventScroll: true });
  }, []);
  return (
    <form
      ref={form}
      aria-labelledby={id}
      className="mt-3 grid max-w-[62ch] grid-cols-[minmax(0,1fr)] gap-4"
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
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        {action && (
          <Button type="submit" variant="primary" className="max-w-full whitespace-normal" aria-describedby={`${id} ${asks}`}>
            {action}
          </Button>
        )}
        {other}
        {onLeave && (
          <Button data-leave variant={action ? "link" : "primary"} aria-describedby={action ? undefined : `${id} ${asks}`} onClick={onLeave}>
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
    <Form problem={problem} action={`Make it a level ${level} heading`} onSubmit={() => onFix({ kind: "heading", level })} onLeave={onLeave}>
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
    <Form problem={problem} asks={asks} action="Use these column names" onSubmit={() => onFix({ kind: "header-row", row })} onLeave={onLeave}>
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

function Describe({ block, problem, draft, onDraft, onFix, onLeave }: FormProps) {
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
          <label className="block text-lg font-semibold">
            What does the picture show?
            <span className="block text-base font-normal text-muted-foreground">Say what a student needs to answer the question: labels, units, values.</span>
            <Textarea
              value={text}
              aria-invalid={!!wrong}
              aria-describedby={wrong}
              className="mt-2 font-normal"
              onChange={({ target }) => {
                setText(target.value);
                onDraft({ text: target.value, describing: true });
              }}
            />
          </label>
        </>
      )}
    </Form>
  );
}

function Reword({ block, problem, draft, onDraft, onFix, onLeave }: FormProps) {
  const { parts } = block as TextBlock;
  const [first, second] = problem.ready ?? [];
  const [text, setText] = useState(() => draft?.text ?? first?.line ?? flatText(parts.slice(...wordsAround(parts, problem.part!))));
  const field = useRef<HTMLTextAreaElement>(null);
  const found = problem.found!;
  useEffect(() => {
    const at = text.indexOf(found);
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
            onClick={() => {
              write((text === second.line ? first : second).line);
              field.current!.focus();
            }}
          >
            {`Here it means "${(text === second.line ? first : second).means}"`}
          </Button>
        )
      }
      onSubmit={() => {
        if (!text.trim()) return "Type the new words first.";
        if (text.includes(found)) return `The line still says "${found}". Change those words, or leave the line as it is.`;
        onFix({ kind: "reword", part: problem.part!, text });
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

function Equation({ block, problem, typed, other, draft, onDraft, onFix, onLeave }: FormProps & { typed: Part[]; other?: ReactNode }) {
  const id = useId();
  const field = useRef<Written>(null);
  return (
    <Form
      problem={problem}
      action="Use this equation"
      other={other}
      onSubmit={() => {
        try {
          onFix({ kind: "equation", part: problem.part!, mathml: field.current?.mathml() ?? "", found: problem.found });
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
            <Suspense fallback={<p className="min-h-58 text-lg sm:min-h-45">Getting the formula field.</p>}>
              <EquationField ref={field} typed={typed} found={problem.found} draft={draft?.text} describedBy={`${id} ${wrong ?? ""}`} invalid={!!wrong} onWrite={(text) => onDraft({ text })} />
            </Suspense>
          </div>
        </>
      )}
    </Form>
  );
}

function Picture({ block, part }: { block: Block; part: number }) {
  const picture = (block as TextBlock).parts[part];
  if (picture.type !== "image") return null;
  if (!picture.src) return <p className="text-lg">This kind of picture cannot be shown here. Look for it in your Word file.</p>;
  const [wide, high] = picture.inches ?? [];
  return (
    <img
      src={picture.src}
      alt="The picture from the worksheet"
      style={high ? { height: `${high}in`, aspectRatio: `${wide} / ${high}` } : undefined} // its place is kept while it loads, so the buttons stay in view
      className="max-h-[clamp(8rem,100vh-36rem,14rem)] min-h-20 max-w-full justify-self-start rounded-paper bg-[#fff] object-contain forced-color-adjust-none shadow-paper dark:brightness-[0.82]"
    />
  );
}
