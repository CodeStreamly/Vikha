// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plugin `vikha`: the rule names the configuration uses, each rule with a description of its own.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Linter } from 'eslint';
import { vikha } from '../../lint/plugin.ts';

void test('the plugin holds the sixteen rules under the names the configuration uses', () => {
  assert.deepEqual(Object.keys(vikha.rules ?? {}).sort(), [
    'file-name',
    'layer-names',
    'max-test-lines',
    'no-assertionless-test',
    'no-comment-in-test',
    'no-computed-expectation',
    'no-conditional-assertion',
    'no-duplicate-title',
    'no-fixed-delay',
    'no-inline-test-data',
    'no-skipped-test',
    'no-swallowed-error',
    'no-ticket-key',
    'no-weak-assertion',
    'only-tsdoc-comments',
    'test-file-header',
  ]);
});

void test('every rule describes itself in a sentence that ends with a full stop', () => {
  const described = Object.values(vikha.rules ?? {}).map((rule) => {
    const description = typeof rule === 'function' ? '' : (rule.meta?.docs?.description ?? '');
    return /^[A-Z].*\.$/.test(description);
  });
  assert.deepEqual(described, [
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
});

void test('every message of every rule is a sentence that ends with a full stop', () => {
  const messages = Object.values(vikha.rules ?? {}).flatMap((rule) =>
    typeof rule === 'function' ? [] : Object.values(rule.meta?.messages ?? {}),
  );
  assert.deepEqual(
    messages.filter((message) => !/^(?:[A-Z]|\{\{).*\.$/s.test(message)),
    [],
  );
  assert.equal(messages.length, 21);
});

void test('every rule refuses an option, since none takes any', () => {
  const refused = Object.keys(vikha.rules ?? {}).filter((name) => {
    try {
      new Linter().verify('const a = 1;\n', [
        { plugins: { vikha }, rules: { [`vikha/${name}`]: ['error', { any: 1 }] } },
      ]);
      return false;
    } catch (error: unknown) {
      return error instanceof Error;
    }
  });
  assert.equal(refused.length, 16);
});
