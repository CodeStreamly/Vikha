// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Lints a snippet with one of the repository's own rules and nothing else, so a rule's test sees only that rule.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { vikha } from '../../lint/plugin.ts';

/** One linter for every probe: it holds no state between calls. */
const linter = new Linter();

/**
 * What the rule `vikha/<rule>` reports in a snippet, one `line:messageId` per finding, in source order.
 *
 * @remarks
 * A `.ts` name is parsed by typescript-eslint's parser, any other by ESLint's own. A snippet that does not parse
 * comes back as `line:fatal`, so a broken probe cannot pass for a clean one. A disable directive that disables
 * nothing is not reported: the probes hold directives only to show the rule lets them be.
 */
export function findings(rule: string, code: string, file = 'probe.test.ts'): string[] {
  return verify(rule, code, file).map(
    (message) => `${String(message.line)}:${message.fatal === true ? 'fatal' : String(message.messageId)}`,
  );
}

/** The text of each message the rule `vikha/<rule>` reports in a snippet, in source order. */
export function texts(rule: string, code: string, file = 'probe.test.ts'): string[] {
  return verify(rule, code, file).map(({ message }) => message);
}

/** The messages of one rule over a snippet. */
function verify(rule: string, code: string, file: string): Linter.LintMessage[] {
  const config: Linter.Config[] = [
    { linterOptions: { reportUnusedDisableDirectives: 'off' } },
    { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } },
    { files: ['**/*.ts', '**/*.js'], plugins: { vikha }, rules: { [`vikha/${rule}`]: 'error' } },
  ];
  return linter.verify(code, config, file);
}

/**
 * One test per row of a rule's tables: each reported snippet gives exactly its findings, each allowed one none.
 *
 * @remarks
 * A reported row is the case's name, the snippet and its `line:messageId` findings; an allowed row the name and the
 * snippet.
 */
export function ruleTable(rule: string, reported: [string, string, string[]][], allowed: [string, string][]): void {
  for (const [what, code, expected] of reported) {
    void test(`reports ${what}`, () => {
      assert.deepEqual(findings(rule, code), expected);
    });
  }
  for (const [what, code] of allowed) {
    void test(`leaves ${what} alone`, () => {
      assert.deepEqual(findings(rule, code), []);
    });
  }
}
