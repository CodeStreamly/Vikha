// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The reason a job given up on is reported with, read from each output pg-boss keeps for a failed job. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { reasonOf } from '../../src/infrastructure/database/jobs.ts';

test('a failed job is given up on with the message of its error, of a timeout, or its whole output', () => {
  const failures = [
    { name: 'Error', message: 'the tracker did not answer', stack: 'Error: the tracker did not answer' },
    { value: { message: 'job timed out' } },
    { value: 7 },
    null,
  ];
  assert.deepEqual(failures.map(reasonOf), ['the tracker did not answer', 'job timed out', '{"value":7}', 'null']);
});
