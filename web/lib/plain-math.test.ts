// The two ways from typed math to an equation, with one press and through the teacher's own form, have to give the same words.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { sayMath, startSpeech } from "../../core/listen.ts";
import { safeMathml } from "../../core/mathml.ts";
import { raisedMath } from "../../core/raised.ts";
import { typedMath } from "../../core/text.ts";
import type { Part } from "../../core/types.ts";
import { fromPlain, toMathml, typedPlain } from "./plain-math.ts";

before(() => startSpeech());
const heard = (plain: string) => sayMath(toMathml(fromPlain(plain)));

test("an equation made without asking is the one the teacher's own form starts with", () => {
  // "x{2}" has a raised 2 and "v[0]" a lowered 0.
  for (const line of ["101[2]", "a[n] = 3n + 1", "log[3]9", "sin{2} x + cos{2} x", "tan{-1}(1)", "36 units{2}", "x{2} - 5x + 6 = 0", "3{x + 1} = 27", "2{3} · 2{4} = 2{7}", "v{2} = v[0]{2} + 2ad", "2(x + 3){2} - 1", "AB{2} + BC{2} = AC{2}", "12 in{2}", "9.8 m/s{2}", "2.7 g/cm{3}", "mol/dm{3}", "1 kg·m/s{2}", "10{-3} m", "f(x) = x{2} + 1", "x{2} ≤ 4", "((x + 1){2} - 3){2} = 0"]) {
    const parts = line.split(/([{[][^}\]]*[}\]])/).filter(Boolean).map((text): Part => (/^[{[]/.test(text) ? { type: "text", text: text.slice(1, -1), script: text[0] === "{" ? "sup" : "sub" } : { type: "text", text }));
    const [typed] = typedMath(parts);
    assert.equal(sayMath(safeMathml(raisedMath(parts, typed)!)), heard(typedPlain(parts, typed.from)), line);
  }
});

test("bars inside bars are read in pairs", () => {
  assert.equal(heard(typedPlain([{ type: "text", text: "Solve ||x - 3| - 5| = 2." }])), "the absolute value of the absolute value of x minus 3 minus 5 equals 2");
});

test("units and the x that means times are read as such", () => {
  assert.deepEqual(["12 in^2", "3 x 10^8", "3x + 2"].map(heard), ["12 in squared", "3 times 10 to the eighth power", "3 x plus 2"]);
});

test("only f(x) and g(3) are functions, and two amounts with their units are one fraction", () => {
  for (const [plain, words] of [["45 g / 15 cm^3", "45 g over 15 cm cubed"], ["120 mi / 2 h", "120 mi over 2 h"], ["d = 45 g ÷ 15", "d equals 45 g divided by 15"], ["g/2", "g over 2"], ["mgh = 5", "m g h equals 5"], ["1/2 g t^2", "one half g t squared"], ["f(x) = x^2", "f of x equals x squared"], ["g(3) = 9", "g of 3 equals 9"]])
    assert.equal(heard(plain), words, plain);
});

test("a raised 0 or o is offered as degrees, and as a power where nothing speaks of an angle", () => {
  const raised = (before: string, small: string, after = "") => typedPlain([{ type: "text", text: before }, { type: "text", text: small, script: "sup" }, { type: "text", text: after }]);
  assert.deepEqual([raised("Angle A is (2x + 10)", "0"), raised("angle B is x", "0", ". Find x."), raised("Turn it 90", "0", " left."), raised("It is x", "o")], ["(2x + 10)°", "x°", "90°", "x°"]);
  assert.deepEqual([raised("What is 5", "0", "?"), raised("x", "0", " = 1")], ["5^0", "x^0 = 1"]);
});
