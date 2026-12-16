// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-computed-expectation`: an expected value folded from the input under test is reported.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings, texts } from './probe.ts';

/** The snippet a case runs: one test over `items`, with these lines in its body. */
function inTest(...lines: string[]): string {
  return ["test('a', () => {", '  const items = [1, 2];', ...lines.map((line) => `  ${line}`), '});', ''].join('\n');
}

/** Snippets the rule reports, by how the expected value is computed. */
const REPORTED: [string, string, string[]][] = [
  ['folded in place', inTest('assert.equal(total(items), items.reduce((a, b) => a + b, 0));'), ['3:refolded']],
  [
    'folded into a binding',
    inTest('const expected = items.map((n) => n * 2);', 'assert.deepEqual(double(items), expected);'),
    ['4:refolded'],
  ],
  [
    'folded from the right',
    inTest('assert.equal(total(items), items.reduceRight((a, b) => a + b, 0));'),
    ['3:refolded'],
  ],
  [
    'folded against a function whose name only contains a builder word',
    inTest('assert.deepEqual(remakeRows(items), items.map((n) => n));'),
    ['3:refolded'],
  ],
  [
    'folded while the input also passes through a method',
    inTest('assert.deepEqual(double(items.slice()), items.slice().map((n) => n));'),
    ['3:refolded'],
  ],
  ['folded for t.assert', inTest('t.assert.deepStrictEqual(sorted(items), items.sort());'), ['3:refolded']],
  ['folded for strictEqual', inTest('assert.strictEqual(count(items), items.filter(Boolean));'), ['3:refolded']],
  [
    'folded for partialDeepStrictEqual',
    inTest('assert.partialDeepStrictEqual(rows(items), items.map((n) => n));'),
    ['3:refolded'],
  ],
  [
    'folded at the top level, outside any test',
    'const items = [1];\nconst expected = items.filter(Boolean);\nassert.deepEqual(kept(items), expected);\n',
    ['3:refolded'],
  ],
  [
    'folded while other asserts pin other values',
    inTest(
      'const expected = items.flatMap((n) => [n]);',
      'assert.ok(expected);',
      'assert.equal(other, 3);',
      'assert.equal(expected, other);',
      'assert.deepEqual(flat(items), expected);',
    ),
    ['7:refolded'],
  ],
];

/** Snippets the rule leaves alone, by what the expected side is. */
const ALLOWED: [string, string][] = [
  ['a literal', inTest('assert.equal(total(items), 3);')],
  [
    'a fold pinned to a literal too',
    inTest(
      'const expected = items.reduce((a, b) => a + b, 0);',
      'assert.equal(expected, 3);',
      'assert.equal(total(items), expected);',
    ),
  ],
  ['a fold over a value the code never received', inTest('assert.deepEqual(double(items), [3, 4].map((n) => n));')],
  ['a fold compared with a fixture builder', inTest('assert.deepEqual(makeRows(items), items.map((n) => n));')],
  ['a fold compared with a method call', inTest('assert.deepEqual(items.slice(), items.map((n) => n));')],
  ['a fold in a negated assert', inTest('assert.notDeepEqual(double(items), items.map((n) => n));')],
  ['a fold in a call that is no assert', inTest('check.equal(double(items), items.map((n) => n));')],
  ['a value assert with one argument', inTest('assert.equal(total(items));')],
  ['a spread actual side', inTest('assert.deepEqual(...[double(items)], items.map((n) => n));')],
  ['a spread expected side', inTest('assert.equal(total(items), ...rest);')],
  ['a name declared nowhere', inTest('assert.equal(total(items), expected);')],
  ['a binding with no value', inTest('let expected;', 'assert.equal(total(items), expected);')],
  ['an imported binding', `import { expected } from 'x';\n${inTest('assert.equal(total(items), expected);')}`],
  ['a computed member call', inTest("assert.deepEqual(double(items), items['map']((n) => n));")],
  ['a method that is no fold', inTest('assert.deepEqual(double(items), items.slice());')],
];

for (const [how, code, expected] of REPORTED) {
  void test(`reports an expected value ${how}`, () => {
    assert.deepEqual(findings('no-computed-expectation', code, 'probe.test.js'), expected);
  });
}

for (const [what, code] of ALLOWED) {
  void test(`leaves ${what} alone`, () => {
    assert.deepEqual(findings('no-computed-expectation', code, 'probe.test.js'), []);
  });
}

void test('the report names the input folded again and the fold', () => {
  const code = inTest('assert.deepEqual(double(items), items.map((n) => n * 2));');
  assert.deepEqual(
    texts('no-computed-expectation', code, 'probe.test.js').map((text) => text.slice(0, 44)),
    ['The expected value folds `items` with .map()'],
  );
});
