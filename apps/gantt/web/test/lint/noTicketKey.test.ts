// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-ticket-key`: a comment never names a tracker key, while a standard's number passes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings, texts } from './probe.ts';

void test('reports a key in a TSDoc block, once per comment', () => {
  assert.deepEqual(findings('no-ticket-key', '/** Fixed in VK-12 and VK-13. */\nconst a = 1;\n'), ['1:key']);
});

void test('reports a key in a line comment', () => {
  assert.deepEqual(findings('no-ticket-key', 'const a = 1; // AB-123\n'), ['1:key']);
});

void test('reports a key that follows a standard in the same comment', () => {
  assert.deepEqual(findings('no-ticket-key', '/** UTF-8 since AB2-7. */\nconst a = 1;\n'), ['1:key']);
});

void test('passes the names of standards with their numbers', () => {
  const code = '/** UTF-8, ISO-8601, SHA-256, RFC-9110, ECMA-262, AGPL-3, GPL-2 and LGPL-3. */\nconst a = 1;\n';
  assert.deepEqual(findings('no-ticket-key', code), []);
});

void test('passes a range, a lower-case word with a number, and a key in a string', () => {
  const code = "/** Days 3-4 of step-2. */\nconst a = 'VK-12';\n";
  assert.deepEqual(findings('no-ticket-key', code), []);
});

void test('passes the card a known issue names at the end of its words, on whichever line', () => {
  const code =
    '/**\n * Adds.\n *\n * @knownIssue scope - not kept yet (VH-24): refused\n * @knownIssue design - drawn\n * later (VH-7)\n */\nconst a = 1;\n';
  assert.deepEqual(findings('no-ticket-key', code), []);
});

void test('reports a card named beside the mark, in the words of another tag, bare, or of another project', () => {
  const comments = [
    '/** Adds (VH-24). */',
    '/**\n * Adds (VH-24).\n *\n * @knownIssue scope - not kept yet (VH-7)\n */',
    '/**\n * @knownIssue scope - not kept yet (VH-7)\n * @perf cached (VH-24)\n */',
    '/** @knownIssue scope - not kept since VH-24 (VH-7) */',
    '/** @knownIssue scope - not kept yet (AB-24) */',
  ];
  assert.deepEqual(
    comments.map((comment) => findings('no-ticket-key', `${comment}\nconst a = 1;\n`)),
    comments.map(() => ['1:key']),
  );
});

void test('the report names the key it found', () => {
  assert.deepEqual(
    texts('no-ticket-key', '/** Fixed in VK-12. */\nconst a = 1;\n').map((text) => text.slice(0, 22)),
    ['VK-12 is a tracker key'],
  );
});
