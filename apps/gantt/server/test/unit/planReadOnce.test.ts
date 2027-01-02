// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A plan read again asks its database for nothing while nothing was saved: its records are read once a change, once a
 * day, and once more when the day's rates come.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import type { PlanSources } from '../../src/application/planSources.ts';
import { PlanService } from '../../src/application/refresh.ts';
import type { DayRates } from '../../src/domain/planningRates.ts';
import { HeldByMany, keeping } from '../heldByMany.ts';
import { makePlanSources } from '../moneyServices.ts';
import { makeStoredRent } from '../otherCosts.ts';
import { makeDayRates } from '../rates.ts';
import { CLOCK, loadedPayments, MemoryCosts, type MemoryPayments } from '../support.ts';
import { BY_ITSELF } from '../../src/application/author.ts';

/** The records of payments, and how often they were read. */
interface Counted {
  readonly payments: MemoryPayments;
  readonly reads: () => number;
}

/** The fixtures' payments, their readings counted. */
async function countedPayments(): Promise<Counted> {
  const payments = await loadedPayments();
  const all = payments.all.bind(payments);
  let reads = 0;
  payments.all = () => {
    reads += 1;
    return all();
  };
  return { payments, reads: () => reads };
}

/** A server of the workspace that read its plan once, and how often it read the payments since. */
async function readOnce(
  held: HeldByMany,
  over: Partial<PlanSources> = {},
): Promise<{ readonly server: PlanService; readonly since: () => number }> {
  const { payments, reads } = await countedPayments();
  const server = held.server({ payments, ...over });
  await server.last();
  const before = reads();
  return { server, since: () => reads() - before };
}

test('AC6: with nothing saved since, a plan read again reads no record, and one saved elsewhere is read once', async () => {
  const held = new HeldByMany();
  const { server, since } = await readOnce(held);
  await server.last();
  const untouched = since();
  await held.told();
  await server.last();
  await server.last();
  assert.deepEqual([untouched, since()], [0, 1]);
});

test('AC6: a save of a task reads no payment before it, and one read of them draws the plan after it', async () => {
  const held = new HeldByMany();
  const { server, since } = await readOnce(held);
  await server.rebuiltAfter(() => held.told(keeping('ACME-2')), BY_ITSELF.heldStill);
  await server.last();
  assert.equal(since(), 1);
});

test('AC6: a payment saved here is on the plan at once, read once for the save and the reading after it', async () => {
  const held = new HeldByMany();
  const { server, since } = await readOnce(held);
  await held.told();
  await server.reloadPayments();
  await server.last();
  assert.deepEqual([since(), held.reads], [1, 2]);
});

test('where no save moves a number the records are read at every reading', async () => {
  const { payments, reads } = await countedPayments();
  const server = new PlanService(makePlanSources(payments));
  await server.last();
  const before = reads();
  await server.last();
  assert.equal(reads() - before, 1);
});

test('a plan drawn yesterday is drawn again for today, though nothing was saved', async () => {
  let day = '2026-12-03';
  const clock = { ...CLOCK, today: () => day };
  const { server } = await readOnce(new HeldByMany(), { clock });
  const before = (await server.last()).plan.today;
  day = '2026-12-04';
  assert.deepEqual([before, (await server.last()).plan.today], ['2026-12-03', '2026-12-04']);
});

/** The rates of the day, offered only once they come. */
function makeLateRates() {
  let offered: DayRates | null = null;
  const now = (): Promise<DayRates | null> => Promise.resolve(offered);
  const come = (): void => {
    offered = makeDayRates();
  };
  return { rates: { offered: now, ofDay: now, reporter: { report: () => undefined } }, come };
}

test('the rates of the day, come after the plan was drawn, are on it at the next reading, and read once', async () => {
  const { rates, come } = makeLateRates();
  const { server, since } = await readOnce(new HeldByMany(), { rates });
  come();
  const { plan } = await server.last();
  await server.last();
  assert.deepEqual([since(), plan.finance?.offeredFrom?.['PLN']?.day], [1, '2026-12-03']);
});

test('a rate kept with the records is of the day itself, waited for, though an earlier list is offered at once', async () => {
  const { payments } = await countedPayments();
  const costs = new MemoryCosts();
  costs.stored.set('CO-003', makeStoredRent({ amount: { minor: 150_000, currency: 'PLN' } }));
  const rates = {
    offered: () => Promise.resolve(makeDayRates('2026-12-02')),
    ofDay: () => Promise.resolve(makeDayRates()),
    reporter: { report: () => undefined },
  };
  const { plan } = await new HeldByMany().server({ payments, costs, rates }).last();
  assert.equal(plan.finance?.rateSources?.['PLN']?.day, '2026-12-03');
});

test('a company that reads no tracker has no address its tasks open at', async () => {
  const { taskUrlBase: none, ...sources } = makePlanSources(await loadedPayments());
  assert.deepEqual([none, (await new PlanService(sources).last()).plan.taskUrlBase], [undefined, '']);
});

test('a rate that comes late and cannot be kept is kept at the next reading, and nothing is read after that', async () => {
  const { payments, reads } = await countedPayments();
  const [{ rates, come }, costs] = [makeLateRates(), new MemoryCosts()];
  costs.stored.set('CO-003', makeStoredRent({ amount: { minor: 150_000, currency: 'PLN' } }));
  const server = new HeldByMany().server({ payments, costs, rates });
  await server.last();
  come();
  vi.spyOn(payments, 'keepRates').mockRejectedValueOnce(new Error('the connection is gone'));
  await server.last();
  const refused = payments.fin?.rates['PLN'];
  await server.last();
  const before = reads();
  await server.last();
  assert.deepEqual([refused, payments.fin?.rates['PLN'], reads() - before], [undefined, 0.25, 0]);
});

test('what is to be done before a reading is done before each: of the plan, of what it is drawn from and of its people', async () => {
  const { server } = await readOnce(new HeldByMany());
  const opening = vi.fn<() => Promise<void>>(() => Promise.resolve());
  server.openWith(opening);
  const askedAfter = async (reading: Promise<unknown>): Promise<number> => {
    await reading;
    return opening.mock.calls.length;
  };
  const counts = [
    await askedAfter(server.last()),
    await askedAfter(server.ground()),
    await askedAfter(server.namedPeople()),
  ];
  assert.deepEqual(counts, [1, 2, 3]);
});
