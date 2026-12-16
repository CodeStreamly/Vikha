// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The naming rules as the page applies them: each kind of bad name is refused, and the names the code uses pass.
 *
 * @remarks
 * The snippets are linted by the page's own configuration with type information, as `pnpm run lint` does, under the
 * name of a source file of the page (its text replaced), since a boolean is known only from its type.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint } from 'eslint';

/** The page's folder, where its `eslint.config.mjs` is. */
const PAGE = import.meta.dirname.replace(/\/test\/lint$/, '');

/** One linter for every snippet. */
const eslint = new ESLint({ cwd: PAGE });

/** The naming findings in a snippet, as `line:name`. */
async function names(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: `${PAGE}/src/domain/plan.ts` });
  const messages = result?.messages ?? [];
  return messages
    .filter(({ ruleId }) => ruleId === '@typescript-eslint/naming-convention')
    .map(({ line, message }) => `${String(line)}:${/`([^`]+)`/u.exec(message)?.[1] ?? ''}`);
}

/** Snippets that break the naming rules, each with the name reported. */
const REFUSED: [string, string, string][] = [
  ['a whole name that is no name', '/** A. */\nexport const data = [1];\n', '2:data'],
  ['a type that is no name', '/** A. */\nexport type Info = string;\n', '2:Info'],
  ['an interface with an I prefix', '/** A. */\nexport interface IStore {\n  a: number;\n}\n', '2:IStore'],
  ['a boolean without a verb', '/** A. */\nexport const ready = Date.now() > 0;\n', '2:ready'],
  ['a value in snake_case', '/** A. */\nexport const due_date = 1;\n', '2:due_date'],
  ['a type in camelCase', '/** A. */\nexport type plan = string;\n', '2:plan'],
  ['a function named final', '/** A. */\nexport function final(): number {\n  return 1;\n}\n', '2:final'],
];

for (const [what, code, expected] of REFUSED) {
  void test(`refuses ${what}`, async () => {
    assert.deepEqual(await names(code), [expected]);
  });
}

void test('passes a boolean with a verb, a constant, a name with a refused word inside, and a wire property', async () => {
  const code =
    '/** A. */\nexport const isReady = Date.now() > 0;\n/** B. */\nexport const LIMIT = 3;\n' +
    '/** C. */\nexport const tempDir = "x";\n/** D. */\nexport const row = { due_date: 1, "Content-Type": "x" };\n';
  assert.deepEqual(await names(code), []);
});
