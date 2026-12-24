// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's «The money has not come» over HTTP: kept on late money, refused with why on money that came, and refused
 * when the save does not say what it was opened on.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app } from '../agent.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { posted, read } from '../authorizing.ts';
import { makeLogEntry } from '../factories.ts';
import { loadedPayments, storedPayment } from '../support.ts';

/** What the button sends: the change alone, with no reason. */
const NOT_COME = {
  seen: 0,
  change: { action: 'payment.notCome', by: 'dev-1', comment: '', summary: '«Advance»: the money has not come' },
};

/** What this save of the payment is answered, on a copy where the second payment's money never came, this said of it. */
async function saved(id: string, body: object, log: StoredPayment['log'] = []): Promise<[number, unknown]> {
  const payments = await loadedPayments();
  payments.stored.set('PL-2', { ...storedPayment('PL-2'), received: [], log });
  const fetch = await app(undefined, {}, payments);
  return read(await fetch(posted(`/api/payments/${id}`, body)));
}

test('#444 AC4: that late money has not come is kept with who said it, and answered on the payment', async () => {
  const [status, body] = await saved('PL-2', NOT_COME);
  const { payment } = z.object({ payment: z.object({ notCome: z.unknown() }) }).parse(body);
  assert.deepEqual([status, payment.notCome], [200, { date: '2026-12-03', by: 'dev-1' }]);
});

test('#444 AC4: that the money has not come is taken back, and the payment says it no more', async () => {
  const change = { ...NOT_COME.change, action: 'payment.unsaid', summary: 'Taken back' };
  const [status, body] = await saved('PL-2', { seen: 1, change }, [makeLogEntry('payment.notCome')]);
  const line = z.object({ action: z.string(), summary: z.string() });
  const { payment } = z.object({ payment: z.looseObject({ log: z.array(line) }) }).parse(body);
  assert.deepEqual(
    [status, 'notCome' in payment, payment.log.at(-1)],
    [200, false, { action: 'payment.unsaid', summary: 'Taken back' }],
  );
});

test('it is refused with why on money that came, and when the save says no version it was opened on', async () => {
  const why = 'The money of this payment is not late: its day has not passed, or it came.';
  const [unversioned] = await saved('PL-2', { change: NOT_COME.change });
  assert.deepEqual([await saved('PL-1', NOT_COME), unversioned], [[422, { error: why }], 400]);
});
