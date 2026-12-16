// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-inline-test-data`: a test builds its data with a factory (`make*`, `create*`, `build*`, `fake*`)
 * and states its expectations; an object of five or more fields, an email or a UUID written anywhere else in a test
 * file is reported.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings, ruleTable, texts } from './probe.ts';

/** An object literal of `count` fields, `a` to the `count`th letter. */
function fields(count: number): string {
  return `{ ${Array.from('abcdefgh')
    .slice(0, count)
    .map((key) => `${key}: 1`)
    .join(', ')} }`;
}

/** The email the snippets hold, made here so that this file holds none of its own. */
function makeEmail(): string {
  return 'dana@acme.example';
}

/** The UUID the snippets hold. */
function makeUuid(): string {
  return '0b9e2c4a-1f3d-4c8e-9a7b-2d6f5e4c3b1a';
}

const EMAIL = makeEmail();

/** Snippets the rule reports, by what they hold. */
const REPORTED: [string, string, string[]][] = [
  ['an object of five fields in a test', `test('a', () => run(${fields(5)}));\n`, ['1:inline']],
  ['an object of five fields at the top of the file', `const item = ${fields(5)};\n`, ['1:inline']],
  [
    'an object of five fields in a helper not named as a factory',
    `function item() { return ${fields(5)}; }\n`,
    ['1:inline'],
  ],
  [
    'only the outer one of two nested objects',
    `const item = { a: 1, b: 1, c: 1, d: 1, e: ${fields(5)} };\n`,
    ['1:inline'],
  ],
  ['an email in a test', `test('a', () => run('${EMAIL}'));\n`, ['1:hardcoded']],
  ['a UUID in a test', `test('a', () => run('${makeUuid()}'));\n`, ['1:hardcoded']],
  ['an object passed to a call of no name', `test('a', () => run(maker()(${fields(5)})));\n`, ['1:inline']],
  ['an email in a template', `test('a', () => run(\`to \${who} <${EMAIL}>\`));\n`, ['1:hardcoded']],
];

/** Snippets the rule leaves alone, by what they hold. */
const ALLOWED: [string, string][] = [
  ['an object built by a method named as a factory', `const fakes = { makeItem: () => (${fields(6)}) };\n`],
  ['an object built by a class method named as a factory', `class Fakes { makeItem() { return ${fields(6)}; } }\n`],
  ['an object of four fields', `test('a', () => run(${fields(4)}));\n`],
  ['five fields of which one is a spread', `test('a', () => run({ ...base, a: 1, b: 1, c: 1, d: 1 }));\n`],
  ['the fields a test overrides, passed to a factory', `test('a', () => run(makeItem(${fields(6)})));\n`],
  ['an email passed to a factory method', `test('a', () => run(fakes.makePerson({ email: '${EMAIL}' })));\n`],
  ['a factory function', `function makeItem(over = {}) { return { ...${fields(5)}, ...over }; }\n`],
  ['a factory arrow', `const createItem = () => (${fields(5)});\n`],
  ['a fake class built by a factory', `const fakeClock = () => ({ today: 'x', ...${fields(5)} });\n`],
  ['an expected object stated in an assertion', `test('a', () => assert.deepEqual(run(), ${fields(6)}));\n`],
  ['an expected email stated in an assertion', `test('a', () => assert.equal(run(), '${EMAIL}'));\n`],
  ['an email inside a factory', `const makePerson = () => ({ email: '${EMAIL}' });\n`],
  ['a string that is no email', `test('a', () => run('dana at acme', '@scope/name'));\n`],
  ['a user at an IP address', `test('a', () => run('postgresql://nobody@127.0.0.1:1/none'));\n`],
];

ruleTable('no-inline-test-data', REPORTED, ALLOWED);

void test('a file that is no test file, such as the fixtures, is left alone', () => {
  assert.deepEqual(findings('no-inline-test-data', `const item = ${fields(5)};\n`, 'fixtures.ts'), []);
});

void test('the messages say where the data goes', () => {
  assert.deepEqual(texts('no-inline-test-data', `const item = ${fields(5)};\nrun('${EMAIL}');\n`), [
    'An object of 5 fields is built in the test: build it with a factory (make*) in the fixtures, overriding only the fields the test asserts on.',
    'An email or a UUID is written in the test: take it from a factory (make*) in the fixtures.',
  ]);
});
