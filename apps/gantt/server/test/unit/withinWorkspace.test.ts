// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A write in a copy that holds no workspace: the database's refusal of a row with no workspace becomes a reason a
 * person can read, and every other failure passes on as it came.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { RefusedError } from '../../src/domain/recording.ts';
import { withinWorkspace } from '../../src/infrastructure/database/queries.ts';

/** A failure shaped as the database driver gives it: its SQLSTATE and the column it names. */
class DriverError extends Error {
  /** The SQLSTATE. */
  readonly code: string;
  /** The column the refusal names. */
  readonly column: string;

  constructor(code: string, column: string) {
    super(`refused: ${code} on ${column}`);
    this.code = code;
    this.column = column;
  }
}

/** What the write rejected with. */
async function rejectionOf(failure: Error): Promise<unknown> {
  return withinWorkspace(Promise.reject(failure)).then(
    () => null,
    (error: unknown) => error,
  );
}

test('a row refused for naming no workspace is refused with why, the database error kept as its cause', async () => {
  const failure = new DriverError('23502', 'workspace_id');
  const refusal = await rejectionOf(failure);
  assert.ok(refusal instanceof RefusedError);
  assert.deepEqual(
    [refusal.message, refusal.cause],
    ['This copy holds no workspace yet: sign in to make one, then do this again', failure],
  );
});

test('another required column, or another failure on the workspace column, passes on as it came', async () => {
  const failures = [new DriverError('23502', 'title'), new DriverError('23505', 'workspace_id'), new Error('down')];
  const rejections = await Promise.all(failures.map(rejectionOf));
  assert.deepEqual(rejections, failures);
});

test('a write that works answers as it did', async () => {
  assert.equal(await withinWorkspace(Promise.resolve('kept')), 'kept');
});
