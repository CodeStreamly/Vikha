// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The planning rates and those offered (#791) as the page and an AI client are sent them: only to who sees money, and
 * never saying that money closed to them is in some currency.
 *
 * @remarks
 * Dana signs in and allows the Acme Agent (`test/grantPeople.ts`, access token `secret-2`); the company has the website
 * and Lumen Works, and no payments file.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import { answeredIn, app, asked } from '../agent.ts';
import { callWith, read, readCall, toCopy } from '../authorizing.ts';
import { addMoney, makeCompany, type Company } from '../company.ts';
import { danasClient, fromDana } from '../grantPeople.ts';
import { FakeRates, makeDayRates } from '../rates.ts';
import { MemoryPayments } from '../support.ts';

/** The money's settings in an answer that holds the plan; undefined when it has none. */
const TOLD = z.object({ plan: z.object({ finance: z.record(z.string(), z.unknown()).optional() }) });

/** An agent's call answered: its first text. */
const CALLED = z.object({ result: z.object({ content: z.array(z.object({ text: z.string() })) }) });

/** What of the settings no rate changes. */
const UNCHANGED = { reporting: 'USD', paidShare: 0.95 };

/** What an agent adds to the website. */
const SENT = { project: 'Acme — Website', title: 'Second part', dueByContract: '2027-01-15', amount: 4000 };

/** Dana as one who sees the money of the website alone. */
const OF_WEBSITE = { role: 'finance', access: { areas: { money: 'edit' }, projects: ['acmewebsite'] } } as const;

/** The money's settings of this company as Dana, kept so, is sent them: on the page, and by the agent. */
async function toldTo({ money, plans }: Company, dana: Partial<WorkspaceMember>): Promise<unknown[]> {
  const client = await danasClient('propose', { dana, swapped: { money, plan: plans } });
  const [, opened] = await read(await client.fetch(fromDana(toCopy('/api/plan'))));
  const [, called] = await readCall(await client.fetch(callWith('secret-2', 'read_plan', {})));
  const answered: unknown = JSON.parse(CALLED.parse(called).result.content[0]?.text ?? '{}');
  return [opened, answered].map((answer) => TOLD.parse(answer).plan.finance);
}

/** Whose a rate of the bank is, on 3 Dec 2026 unless given. */
function makeFrom(day = '2026-12-03'): object {
  return { name: 'National Bank of Ukraine', day };
}

/** What changes of the settings once a zloty is used in what a person sees. */
function makeZlotyUsed(): object {
  const from = makeFrom();
  return {
    ...{ rates: { USD: 1, PLN: 0.25 }, rateSources: { PLN: from } },
    ...{ offered: { EUR: 1.15, UAH: 0.0238095238 }, offeredFrom: { EUR: from, UAH: from } },
  };
}

test('AC1: a company with no money yet is sent the dollar and what is offered beside it', async () => {
  const [offered, from] = [{ EUR: 1.15, PLN: 0.25, UAH: 0.0238095238 }, makeFrom()];
  const told = {
    ...{ ...UNCHANGED, rates: { USD: 1 } },
    ...{ offered, offeredFrom: { EUR: from, PLN: from, UAH: from } },
  };
  assert.deepEqual(await toldTo(makeCompany(), { role: 'finance' }), [told, told]);
});

test('AC7: one who may not see the money is sent neither the rates nor what is offered', async () => {
  const company = makeCompany();
  await addMoney(company, 'PLN');
  const noMoney = { role: 'manager', access: { areas: { money: 'none' } } } as const;
  assert.deepEqual(await toldTo(company, noMoney), [undefined, undefined]);
});

test('AC8: money in zlotys on a project closed to a person changes nothing of what they are told', async () => {
  const company = makeCompany();
  const before = await toldTo(company, OF_WEBSITE);
  await addMoney(company, 'PLN', { project: 'lumenworks' });
  assert.deepEqual(await toldTo(company, OF_WEBSITE), before);
  await addMoney(company, 'PLN');
  const [page, agent] = await toldTo(company, OF_WEBSITE);
  assert.deepEqual([page, page], [agent, { ...UNCHANGED, ...makeZlotyUsed() }]);
});

test('AC8: such a rate is told as offered today, not as it was taken', async () => {
  const source = new FakeRates({ '2026-12-04': makeDayRates('2026-12-04', { USD: 1, PLN: 0.3 }) });
  const company = makeCompany({ source });
  await addMoney(company, 'PLN', { project: 'lumenworks' });
  company.clock.day = '2026-12-04';
  await company.plans.reloadPayments();
  const told = {
    ...{ ...UNCHANGED, rates: { USD: 1 } },
    ...{ offered: { PLN: 0.3 }, offeredFrom: { PLN: makeFrom('2026-12-04') } },
  };
  assert.deepEqual(await toldTo(company, OF_WEBSITE), [told, told]);
});

test('AC1 AC4: an agent adds a payment in a currency offered and moves it to another, and is refused one unknown', async () => {
  const fetch = await app(undefined, {}, new MemoryPayments());
  const saved = z.object({ payment: z.object({ id: z.string(), currency: z.string() }) });
  const { payment } = await answeredIn(saved, fetch, 'add_payment', { ...SENT, currency: 'PLN' });
  const moved = await answeredIn(saved, fetch, 'change_payment', { payment: payment.id, currency: 'UAH' });
  assert.deepEqual([payment.currency, moved.payment.currency], ['PLN', 'UAH']);
  const refusal = 'USDT is not a currency the plan has a rate for';
  assert.deepEqual(
    [
      await asked(fetch, 'add_payment', { ...SENT, currency: 'USDT' }),
      await asked(fetch, 'change_payment', { payment: payment.id, currency: 'USDT' }),
    ],
    [refusal, refusal],
  );
});
