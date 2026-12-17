// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-fixed-delay`: a test file waits for an event or a fake clock, never a fixed time.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings, ruleTable } from './probe.ts';

/** Waits the rule reports, by how they wait. */
const REPORTED: [string, string, string[]][] = [
  ['a timeout', "test('a', async () => {\n  await new Promise((r) => setTimeout(r, 200));\n});\n", ['2:delay']],
  ['an interval', 'setInterval(tick, 10);\n', ['1:delay']],
  ['a sleep', "test('a', async () => {\n  await sleep(50);\n});\n", ['2:delay']],
  ['a delay', 'await delay(5);\n', ['1:delay']],
  ['a timeout of the global object', 'globalThis.setTimeout(run, 1);\n', ['1:delay']],
  ['a timeout of the window', 'window.setTimeout(run, 1);\n', ['1:delay']],
];

/** Calls the rule leaves alone, by what they are. */
const ALLOWED: [string, string][] = [
  ['a fake clock moved on', 'vi.advanceTimersByTime(200);\n'],
  ['the code under test, which sleeps', 'await waits.sleep(0.05);\n'],
  ['a timeout cleared', 'clearTimeout(handle);\n'],
  ['an event awaited', "await once(server, 'listening');\n"],
];

ruleTable('no-fixed-delay', REPORTED, ALLOWED);

void test('a fixed delay outside a test file is left to the code', () => {
  assert.deepEqual(findings('no-fixed-delay', 'setTimeout(run, 1);\n', 'serving.ts'), []);
});
