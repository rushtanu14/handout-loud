import "mathlive/fonts.css";
import { MathfieldElement } from "mathlive";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { sayMath } from "../../core/listen.ts";
import type { Part, Problem } from "../../core/types.ts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bringUpOpen } from "@/lib/bench";
import { fromPlain, toMathml, toPlain, typedPlain } from "@/lib/plain-math";

MathfieldElement.fontsDirectory = null; // the fonts come with this page, above
MathfieldElement.soundsDirectory = null;
MathfieldElement.speakHook = () => {}; // its own voice can be an online one, which would send the equation to a server
MathfieldElement.textToSpeechMarkup = "ssml_step"; // the one setting that takes the tags out of the words a screen reader gets

/** Asks for the equation as it is right now. What is drawn here can be a few key presses behind. */
export interface Written {
  mathml(): string;
}

interface Props {
  ref: Ref<Written>;
  /** The line with the math in it that this equation replaces, and which words of it. */
  typed: Part[];
  problem: Problem;
  /** What was written here before, in plain text. */
  draft?: string;
  describedBy: string;
  invalid: boolean;
  /** Told what is typed, in plain text, after each change. */
  onWrite: (text: string) => void;
}

/** Two ways to type an equation: a formula field, and plain text for anyone the formula field does not suit. */
export function EquationField({ ref, typed, problem: { part = 0, from = 0 }, draft, describedBy, invalid, onWrite }: Props) {
  const [plain, setPlain] = useState(() => matchMedia("(pointer: coarse)").matches); // a phone's own keyboard is the one its owner knows
  const [text, setText] = useState(() => draft ?? typedPlain(typed, [part, from]));
  const [latex, setLatex] = useState(() => fromPlain(text));
  const place = useRef<HTMLDivElement>(null);
  const formula = useRef<MathfieldElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useImperativeHandle(ref, () => ({ mathml: () => toMathml(plain ? fromPlain(input.current!.value) : formula.current!.value) }), [
    plain,
  ]);
  let heard = latex.trim() ? "This cannot be put into words yet." : "Type the equation to see how it is heard.";
  try {
    heard = `Heard as: ${sayMath(toMathml(latex))}`;
  } catch {
    // Half typed. The reason is shown if the teacher tries to use it like this.
  }

  function write(text: string, latex = fromPlain(text)) {
    setText(text);
    setLatex(latex);
    onWrite(text);
  }

  useEffect(() => {
    if (plain) {
      input.current!.focus({ preventScroll: true });
      return bringUpOpen(); // this field loads after its form came up, and would lie under the band
    }
    const field = (formula.current = new MathfieldElement());
    place.current!.replaceChildren(field); // most settings only work once it is in the page
    field.value = latex;
    field.menuItems = [];
    field.mathVirtualKeyboardPolicy = "manual"; // the keypad opens when its button is pressed, not by itself
    field.keybindings = field.keybindings.filter(({ key }) => key !== "[Escape]"); // Escape stops the voice here, it does not switch to LaTeX
    field.setAttribute("aria-label", "The equation");
    field.setAttribute("aria-describedby", describedBy);
    field.className = "formula";
    // The part that gets the focus sits inside the field. Its name has to follow what is written, and MathLive sets it once.
    const box = field.shadowRoot!.querySelector("[role=textbox]")!;
    const rename = () => {
      let words = "";
      try {
        words = `: ${sayMath(toMathml(field.value))}`;
      } catch {
        // Half typed, so it has no words yet.
      }
      box.setAttribute("aria-label", `The equation${words}`);
    };
    field.shadowRoot!.querySelector("[part=virtual-keyboard-toggle]")!.setAttribute("aria-hidden", "true"); // it opens the keypad, see below
    field.addEventListener("input", () => {
      write(toPlain(field.value), field.value);
      rename();
    });
    box.addEventListener("focus", rename);
    field.addEventListener("beforeinput", (event) => event.inputType === "insertLineBreak" && event.preventDefault()); // or Enter counts as typing, which takes the reason away
    field.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault(); // or the same key press would also press the button that gets the focus next
      setTimeout(() => field.closest("form")?.requestSubmit()); // after what was typed just before, which MathLive reports a moment late
    });
    field.focus();

    const keypad = window.mathVirtualKeyboard;
    const makeRoom = () => {
      document.querySelector(".ML__keyboard")?.setAttribute("aria-hidden", "true"); // its keys have no names, and plain text does the same job
      document.documentElement.style.setProperty("--keypad", `${keypad.boundingRect.height}px`);
      if (keypad.visible) field.closest("form")!.querySelector("[type=submit]")!.scrollIntoView({ block: "nearest" });
    };
    keypad.addEventListener("geometrychange", makeRoom);
    return () => {
      keypad.hide();
      keypad.removeEventListener("geometrychange", makeRoom);
      field.remove();
    };
  }, [plain]);

  useEffect(() => {
    const box = formula.current?.shadowRoot!.querySelector<HTMLElement>("[role=textbox]");
    if (!box || plain) return;
    box.ariaInvalid = String(invalid);
    box.ariaDescribedByElements = describedBy.split(" ").flatMap((id) => document.getElementById(id) ?? []);
  }, [plain, invalid, describedBy]);

  return (
    <div>
      {plain ? (
        <>
          <label className="block text-lg font-semibold">
            The equation in plain text
            <Input
              ref={input}
              value={text}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-describedby={`${describedBy} plain-help`}
              aria-invalid={invalid}
              className="mt-2 font-normal"
              onChange={(event) => write(event.target.value)}
            />
          </label>
          <p id="plain-help" className="mt-2 text-muted-foreground">
            Write x^2 for a power, sqrt(9) for a square root, root(3)(8) for a cube root and{" "}
            <span className="whitespace-nowrap">(x + 1)/(2x)</span> for a fraction.
          </p>
        </>
      ) : (
        <>
          <div ref={place} />
          <p className="mt-2 text-muted-foreground">Type / for a fraction, ^ for a power and sqrt for a root.</p>
        </>
      )}
      <p className="mt-3 text-lg">{heard}</p>
      <Button variant="link" className="mt-1" onClick={() => setPlain(!plain)}>
        {plain ? "Use the formula field" : "Type it as plain text"}
      </Button>
    </div>
  );
}
