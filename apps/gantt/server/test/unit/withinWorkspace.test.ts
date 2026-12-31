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

/** A failure shaped as the database driver gives it: its SQLSTATE, and the column or the constraint it names. */
class DriverError extends Error {
  /** The SQLSTATE. */
  readonly code: string;
  /** The column the refusal names. */
  readonly column: string | undefined;
  /** The constraint the refusal names. */
  readonly constraint: string | undefined;

  constructor(code: string, { column, constraint }: { readonly column?: string; readonly constraint?: string }) {
    super(`refused: ${code} on ${column ?? constraint ?? 'nothing'}`);
    this.code = code;
    this.column = column;
    this.constraint = constraint;
  }
}

/** What the write rejected with. */
async function rejectionOf(failure: Error): Promise<unknown> {
  return withinWorkspace(Promise.reject(failure)).then(
    () => null,
    (error: unknown) => error,
  );
}

test.each([
  { named: 'no workspace', failure: new DriverError('23502', { column: 'workspace_id' }) },
  {
    named: 'a workspace that is gone',
    failure: new DriverError('23503', { constraint: 'finance_workspace_id_fkey' }),
  },
])('a row refused for naming $named is refused with why, the database error its cause', async ({ failure }) => {
  const refusal = await rejectionOf(failure);
  assert.ok(refusal instanceof RefusedError);
  assert.deepEqual(
    [refusal.message, refusal.cause],
    ['This copy holds no workspace yet: sign in to make one, then do this again', failure],
  );
});

test('another required column or row, or another failure on the workspace column, passes on as it came', async () => {
  const [column, constraint] = ['workspace_id', 'finance_workspace_id_fkey'];
  const failures = [
    ...[new DriverError('23502', { column: 'title' }), new DriverError('23505', { column, constraint })],
    ...[new DriverError('23503', { column, constraint: 'receipts_payment_id_fkey' }), new Error('down')],
    new DriverError('23503', { constraint: 'finance_workspace_id_fkey_old' }),
  ];
  const rejections = await Promise.all(failures.map(rejectionOf));
  assert.deepEqual(rejections, failures);
});

test('a write that works answers as it did', async () => {
  assert.equal(await withinWorkspace(Promise.resolve('kept')), 'kept');
});
