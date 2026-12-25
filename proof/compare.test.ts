import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, proof } from './compare.ts';
import { pages } from './pages.ts';

test('every line of both pages is looked for, and one that NVDA says in other words is shown with them', () => {
  // As NVDA could say them: without our commas, and with more around them.
  const say = (change = (line: string) => line) =>
    Object.fromEntries(
      pages.map(({ name, lines }) => [
        name,
        [`heading level 1 ${name}`, ...lines.map((line) => change(line.replaceAll(',', ''))), 'button Clear my answers'],
      ]),
    );
  const { of, ...all } = compare(say());
  assert.deepEqual(all, { same: of, others: [] });
  assert.ok(of > 100);
  const number = pages[0].lines.findIndex((line) => line.endsWith('a equals b')) + 1;
  assert.deepEqual(compare(say((line) => line.replace('a equals b', 'a is b'))), {
    same: of - 1,
    of,
    others: [{ ours: [`Line ${number}. a equals b`], nvda: `line ${number}. a is b` }],
  });
  assert.equal(compare({}).same, 0);
});

test(
  'no repair makes fewer lines the same than on the day NVDA read them',
  { skip: !proof && 'NVDA has not read them yet.' },
  () => {
    assert.ok(
      compare(proof!.said).same >= proof!.first.same,
      'Fewer lines are the same now. If the pages themselves have changed, let NVDA read them again.',
    );
  },
);
