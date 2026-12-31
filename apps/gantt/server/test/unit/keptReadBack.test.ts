// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A change to a payment answers with the payment read back in the same transaction; one that is not there undoes it. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { makeLogEntry } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';

test('a change to a payment that is not there once it is written fails, so nothing of it is kept', async () => {
  const { db, asked } = scriptedDatabase((text) => (/ for (?:key share|update)$/iu.test(text) ? [{ id: 'p1' }] : []));
  const payments = new DbPayments(db, scopeFor('workspace-1'));
  await assert.rejects(
    payments.keepSaid({ id: 'p1', seen: 0 }, makeLogEntry('payment.notCome')),
    new RangeError('no payment p1'),
  );
  assert.match(
    asked.map(({ text }) => text).join('\n'),
    /insert into "?payment_log"?[^]*SELECT \* FROM "payments"[^]*$/iu,
  );
});
