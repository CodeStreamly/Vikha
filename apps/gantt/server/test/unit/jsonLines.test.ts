// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * JSON lines stay whole: each is one write of one object with its newline, its text kept as is.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { stamp, writeLine } from '../../src/common/jsonLines.ts';

test('a line is one JSON object with its newline and its text kept, in one write', () => {
  const writes: string[] = [];
  writeLine({ level: 'error', message: 'café — x' }, { write: (text: string) => writes.push(text) });
  assert.deepEqual(writes, ['{"level":"error","message":"café — x"}\n']);
});

test('the time of a line is UTC to the millisecond with its offset written out', () => {
  assert.match(stamp(), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}\+00:00$/u);
});
