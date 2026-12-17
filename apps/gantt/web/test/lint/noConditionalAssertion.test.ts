// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-conditional-assertion`: an assertion of a test always runs, never only under a branch or a loop.
 */
import { ruleTable } from './probe.ts';

/** Tests the rule reports, by where their assertion sits. */
const REPORTED: [string, string, string[]][] = [
  ['an assertion inside an if', "test('a', () => {\n  if (x) assert.ok(x);\n});\n", ['2:conditional']],
  [
    'an assertion in an else',
    "test('a', () => {\n  if (x) run();\n  else assert.equal(x, 1);\n});\n",
    ['3:conditional'],
  ],
  ['an assertion behind a ternary', "test('a', () => {\n  x ? assert.ok(x) : run();\n});\n", ['2:conditional']],
  ['an assertion behind &&', "test('a', () => {\n  x && assert.ok(x);\n});\n", ['2:conditional']],
  [
    'an assertion in a switch',
    "test('a', () => {\n  switch (x) {\n    case 1:\n      assert.ok(x);\n  }\n});\n",
    ['4:conditional'],
  ],
  ['an assertion in a for…of', "test('a', () => {\n  for (const x of xs) assert.ok(x);\n});\n", ['2:conditional']],
  ['an assertion in a for', "test('a', () => {\n  for (let i = 0; i < n; i++) assert.ok(i);\n});\n", ['2:conditional']],
  ['an assertion in a while', "test('a', () => {\n  while (x) assert.ok(x);\n});\n", ['2:conditional']],
  [
    'an assertion in a catch',
    "test('a', () => {\n  try {\n    run();\n  } catch (e) {\n    assert.ok(e);\n  }\n});\n",
    ['5:conditional'],
  ],
  ['an assertion in a forEach', "it('a', () => {\n  xs.forEach((x) => assert.ok(x));\n});\n", ['2:conditional']],
  ['an assertion in a map', "it('a', () => {\n  xs.map((x) => t.assert.ok(x));\n});\n", ['2:conditional']],
  ['an assertion behind an optional call', "test('a', () => {\n  check?.(assert.ok(x));\n});\n", ['2:conditional']],
];

/** Assertions the rule leaves alone, by where they sit. */
const ALLOWED: [string, string][] = [
  ['an assertion at the top of a test', "test('a', () => {\n  assert.equal(x, 1);\n});\n"],
  [
    'an assertion over values a loop collected',
    "test('a', () => {\n  const seen = xs.map((x) => x.id);\n  assert.deepEqual(seen, [1]);\n});\n",
  ],
  ['an assertion after a branch', "test('a', () => {\n  if (x) run();\n  assert.ok(x);\n});\n"],
  [
    'an assertion of a test declared in a loop',
    "for (const x of xs) {\n  test('a', () => {\n    assert.ok(x);\n  });\n}\n",
  ],
  [
    'an assertion in a subtest declared in a branch',
    "test('a', async (t) => {\n  await t.test('b', () => assert.ok(1));\n});\n",
  ],
  ['an assertion in a try', "test('a', () => {\n  try {\n    assert.ok(1);\n  } finally {\n    stop();\n  }\n});\n"],
  ['an assertion in a helper of the file', 'function check(x) {\n  if (x) assert.ok(x);\n}\n'],
  ['an assertion whose argument branches', "test('a', () => {\n  assert.equal(x ? 1 : 2, 1);\n});\n"],
  ['an assertion under a branch outside any function', 'if (x) assert.ok(x);\n'],
];

ruleTable('no-conditional-assertion', REPORTED, ALLOWED);
