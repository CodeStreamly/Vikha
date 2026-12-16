// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/file-name`: a TypeScript file is named in camelCase or after its one export, a test `<file>.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings, texts } from './probe.ts';

/** A snippet any file may hold. */
const CODE = 'export const a = 1;\n';

for (const name of ['time-off.ts', 'time_off.ts', 'timeOff.spec.ts', 'time.off.ts', '1time.ts', 'timeOff.js.ts']) {
  void test(`refuses the file name ${name}`, () => {
    assert.deepEqual(findings('file-name', CODE, `src/${name}`), ['1:name']);
  });
}

for (const name of ['timeOff.ts', 'money.ts', 'GanttApp.ts', 'plan.test.ts', 'globals.d.ts', 'vitest.config.ts']) {
  void test(`passes the file name ${name}`, () => {
    assert.deepEqual(findings('file-name', CODE, `src/${name}`), []);
  });
}

void test('the report names the file and the rule it breaks', () => {
  assert.deepEqual(
    texts('file-name', CODE, 'src/time_off.ts').map((text) => text.slice(0, 40)),
    ['time_off.ts is no file name of ours: cam'],
  );
});
