// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person says that the money of a payment has not come, or takes it back: what is kept, what the plan shows of it and
 * what is refused.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { DebtAction, DebtChange, GanttPayment } from '@vikha/domain';
import { notComeOf } from '../../src/domain/debts.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { StoredPayment } from '../../src/domain/stored.ts';
import { makeLogEntry } from '../factories.ts';
import { paymentsService } from '../moneyServices.ts';
import { loadedPayments, storedPayment } from '../support.ts';
import { rightsOn } from '../rights.ts';
import { BY_ITSELF } from '../../src/application/author.ts';
import { saverOf } from '../savers.ts';

/** What dev-1 says of the payment, with no reason, as the page's button sends it. */
function makeSaying(action: DebtAction, over: Partial<DebtChange> = {}): DebtChange {
  return { action, by: 'dev-1', comment: '', summary: '«Advance»: the money has not come', ...over };
}

/** The payment expected on 10 Nov 2026, none of its money in. */
function makeOut(over: Partial<StoredPayment> = {}): StoredPayment {
  return { ...storedPayment('PL-2'), received: [], ...over };
}

/** What each of these, said one after another of this payment, answers. */
async function saidOf(payment: StoredPayment, ...changes: readonly DebtChange[]): Promise<GanttPayment[]> {
  const store = await loadedPayments();
  store.stored.set('PL-2', payment);
  const [money] = paymentsService(store);
  const answers: GanttPayment[] = [];
  for (const change of changes) {
    const seen = payment.log.length + answers.length;
    answers.push(await money.say({ id: 'PL-2', seen, ...BY_ITSELF }, change));
  }
  return answers;
}

test('#444 AC4: who said that the money has not come, and when, is in the history and on the payment', async () => {
  const [said] = await saidOf(makeOut(), makeSaying('payment.notCome'));
  const line = { at: '2026-12-03T14:05', ...makeSaying('payment.notCome') };
  assert.deepEqual([said?.notCome, said?.log], [{ date: '2026-12-03', by: 'dev-1' }, [line]]);
});

/** Asserts that nothing is said of the payment any more, both sayings in its history. */
function assertTakenBack(back: GanttPayment | undefined): void {
  assert.deepEqual(
    [back !== undefined && 'notCome' in back, back?.log?.map(({ action }) => action)],
    [false, ['payment.notCome', 'payment.unsaid']],
  );
}

test('#444 AC4: taken back, the payment is as before, both lines in its history', async () => {
  const [, back] = await saidOf(makeOut(), makeSaying('payment.notCome'), makeSaying('payment.unsaid'));
  assertTakenBack(back);
});

test('what was said is taken back also once the money came', async () => {
  const log = [makeLogEntry('payment.notCome', { by: 'pm-1' })];
  const [back] = await saidOf({ ...storedPayment('PL-2'), log }, makeSaying('payment.unsaid'));
  assertTakenBack(back);
});

test('only the last of what was said counts, whatever else happened to the payment since', () => {
  const [said, unsaid] = [makeLogEntry('payment.notCome', { by: 'pm-1' }), makeLogEntry('payment.unsaid')];
  const other = makeLogEntry('receipt.add');
  assert.deepEqual(
    [[], [other], [said, other], [said, unsaid, other], [said, unsaid, said]].map((log) => notComeOf(log)),
    [null, null, { date: '2026-12-03', by: 'pm-1' }, null, { date: '2026-12-03', by: 'pm-1' }],
  );
});

test('money whose day has not passed, or that came, cannot be said not to have come', async () => {
  const refused = { name: 'RefusedError', message: /its day has not passed, or it came/u };
  await assert.rejects(saidOf(makeOut({ dueByContract: '2026-12-03' }), makeSaying('payment.notCome')), refused);
  await assert.rejects(saidOf(storedPayment('PL-2'), makeSaying('payment.notCome')), refused);
});

test('nothing is taken back that nobody said, and a stranger says nothing', async () => {
  await assert.rejects(saidOf(makeOut(), makeSaying('payment.unsaid')), /there is nothing to take back/u);
  await assert.rejects(saidOf(makeOut(), makeSaying('payment.notCome', { by: 'stranger' })), RefusedError);
});

test('a payment its person does not see, or changed since it was opened, is not said anything of', async () => {
  const [money] = paymentsService(await loadedPayments());
  const saying = makeSaying('payment.notCome');
  await assert.rejects(money.say({ id: 'PL-2', seen: 0, ...saverOf(rightsOn([])) }, saying), { name: 'NotFoundError' });
  await assert.rejects(money.say({ id: 'PL-404', seen: 0, ...BY_ITSELF }, saying), { name: 'NotFoundError' });
  const changed = makeOut({ log: [makeLogEntry('receipt.delete')] });
  const store = await loadedPayments();
  store.stored.set('PL-2', changed);
  const [late] = paymentsService(store);
  await assert.rejects(late.say({ id: 'PL-2', seen: 0, ...BY_ITSELF }, saying), { name: 'ConflictError' });
});
