// The lines that ask something and have no box to answer in: the teacher can say that they need none, and take that back.
import { ArrowUUpLeftIcon } from "@phosphor-icons/react";
import { useMemo } from "react";
import type { Worksheet } from "../../core/types.ts";
import { Button } from "@/components/ui/button";
import { type Open, setSteps, type Step } from "@/lib/desk";
import { withNoBox } from "@/lib/engine";

interface Props {
  open: Open;
  sheet: Worksheet;
  noSpace: number[];
  /** Runs after each press, for the button that had the focus goes away. */
  onChange: () => void;
}

export function NoBox({ open: { worksheet, steps }, sheet, noSpace, onChange }: Props) {
  const none = useMemo(() => withNoBox(worksheet, steps), [worksheet, steps]);
  const change = (now: Step[]) => {
    setSteps(now);
    onChange();
  };
  return (
    <>
      {noSpace.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          {noSpace.some((i) => sheet.blocks[i].kind !== "table") && (
            <p>If the student should answer on a line without a box, go to that line and give it one.</p>
          )}
          <Button
            onClick={() =>
              change([...steps, ...noSpace.map((i): Step => ({ path: [i], fix: { kind: "answer-space", lines: 0 } }))])
            }
          >
            {noSpace.length === 1 ? "This line needs" : `These ${noSpace.length} lines need`} no box
          </Button>
        </div>
      )}
      {none.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4">
          <p id="no-box">{none.length === 1 ? "1 line gets" : `${none.length} lines get`} no box.</p>
          <Button variant="link" aria-describedby="no-box" onClick={() => change(steps.filter((step) => !none.includes(step)))}>
            <ArrowUUpLeftIcon aria-hidden />
            Undo
          </Button>
        </div>
      )}
    </>
  );
}
