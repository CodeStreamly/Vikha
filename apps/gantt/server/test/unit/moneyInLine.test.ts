// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The saves of one workspace's money wait for each other inside the server, one connection for them all: however many
 * wait, the rest of the copy is served.
 *
 * @remarks
 * The pool and pg are the real ones over a stand-in for the server's end of the wire; the clock is the test's.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { startingFinance } from '../../src/domain/importing.ts';
import { connect } from '../../src/infrastructure/database/connection.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { makeLogEntry } from '../factories.ts';
import { postgresWire } from '../postgresWire.ts';

/** How long a connection is waited for, and a statement with no answer, in milliseconds. */
const [CONNECTION_MS, SILENT_MS] = [10_000, 70_000];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test.each<[string, string, (store: DbPayments) => Promise<unknown>]>([
  ['rates taken, which wait for the turn', "hashtext('payments')", (store) => store.keepRates(startingFinance(null))],
  [
    'words on a payment, which wait for its row',
    'from "payments"',
    (store) => store.keepSaid({ id: 'PL-1', seen: 1 }, makeLogEntry('payment.notCome')),
  ],
])('eight saves of %s hold up nobody in another workspace, and each has its own try', async (_what, waiting, save) => {
  const wire = postgresWire((text) => text.includes(waiting));
  const db = connect('postgresql://acme@127.0.0.1/acme');
  const store = new DbPayments(db, scopeFor('workspace-1'));
  const saved = Promise.allSettled(Array.from({ length: 8 }, () => save(store)));
  await vi.advanceTimersByTimeAsync(1);
  const read = Promise.allSettled([sql`SELECT name FROM workspaces WHERE id = ${scopeFor('workspace-2')}`.execute(db)]);
  await vi.advanceTimersByTimeAsync(CONNECTION_MS);
  assert.equal((await read)[0].status, 'fulfilled');
  await vi.advanceTimersByTimeAsync(8 * SILENT_MS);
  const tries = wire.asked.filter(([, text]) => text.includes(waiting));
  assert.deepEqual([(await saved).map(({ status }) => status), tries.length], [Array(8).fill('rejected'), 8]);
});
