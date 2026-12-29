// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A procurement changed, removed and brought back over MCP (#815), by the page's own rules, each line of its history
 * signed as an agent's.
 *
 * @remarks
 * The workspace's key works over the fixtures, where a monthly tool of 30 dollars is recorded first; Dana works through
 * an agent of their own (`test/grantPeople.ts`) where what a person may see matters.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { AGREED_BY_DEV, answeredIn, app, appAfter, asked } from '../agent.ts';
import { makeAgentCost } from '../factories.ts';
import { danasClient, danasPlanClient, toldBy } from '../grantPeople.ts';
import { makeEmptyPlan } from '../planning.ts';
import { callerOf } from '../workingAgent.ts';

/** The procurement recorded first. */
const FIRST = { cost: 'CO-001' };

/** The fixtures' project Dana is let into, or kept away from. */
const WEBSITE = 'acmewebsite';

/** The procurement an answer holds. */
const COST = z.object({
  cost: z.looseObject({ log: z.array(z.looseObject({ agent: z.string(), summary: z.string() })) }),
});

/** The procurement a tool answers with. */
async function kept(...sent: Parameters<typeof asked>) {
  return (await answeredIn(COST, ...sent)).cost;
}

test('AC2: an agent changes only what it names of a procurement, and the history says an agent did', async () => {
  const fetch = await appAfter('record_cost', makeAgentCost());
  const asIs = await kept(fetch, 'change_cost', { ...FIRST, title: 'Design seats' });
  const cost = await kept(fetch, 'change_cost', { ...FIRST, amount: 45, seats: 3, to: '2027-11-30', owner: 'dev-1' });
  assert.deepEqual(
    { ...cost, log: cost.log.map(({ agent, summary }) => `${agent}: ${summary}`) },
    {
      ...{ ...asIs, amount: 45, seats: 3, to: '2027-11-30', owner: 'dev-1' },
      log: ['Agent: added Design seats', 'Agent: changed Design seats', 'Agent: changed Design seats'],
    },
  );
});

test('AC2: a procurement moves to a project an agent names by any of its names, and off it again', async () => {
  const fetch = await appAfter('record_cost', makeAgentCost());
  const moved = await kept(fetch, 'change_cost', { ...FIRST, project: 'acme website' });
  const off = await kept(fetch, 'change_cost', { ...FIRST, project: null });
  assert.deepEqual([moved['project'], off['project']], [WEBSITE, null]);
});

test('AC2: an agent changes the procurement it names, not another', async () => {
  const fetch = await appAfter('record_cost', makeAgentCost());
  await kept(fetch, 'record_cost', makeAgentCost({ title: 'Error tracker' }));
  const { id, title, amount } = await kept(fetch, 'change_cost', { cost: 'CO-002', amount: 45 });
  assert.deepEqual([id, title, amount], ['CO-002', 'Error tracker', 45]);
});

test('AC2: a fee is recorded with the payments it is paid for, in its currency at the rate an agent names', async () => {
  const fetch = await app();
  const fee = { ...makeAgentCost({ kind: 'fee', billing: 'once', currency: 'EUR' }), payments: ['PL-1'], rate: 1.2 };
  const cost = await kept(fetch, 'record_cost', { ...fee, note: 'By agreement' });
  const { payments, rate, rateSource, note } = cost;
  assert.deepEqual([payments, rate, rateSource, note], [['PL-1'], 1.2, 'manual', 'By agreement']);
});

test('AC2 AC3: a procurement an agent removed is brought back as it was, with its history, and only once', async () => {
  const fetch = await appAfter('record_cost', makeAgentCost());
  await asked(fetch, 'change_cost', { ...FIRST, seats: 2 });
  await asked(fetch, 'remove_cost', FIRST);
  const gone = await asked(fetch, 'change_cost', { ...FIRST, amount: 45 });
  const back = await kept(fetch, 'restore_cost', FIRST);
  const again = await asked(fetch, 'restore_cost', FIRST);
  assert.deepEqual(
    [gone, back['amount'], back.log.map(({ agent, summary }) => `${agent}: ${summary}`), again],
    [
      'No procurement «CO-001» among those that may be seen',
      30,
      ['added', 'changed', 'removed', 'brought back'].map((what) => `Agent: ${what} Design seats`),
      'No procurement «CO-001» was removed',
    ],
  );
});

test('AC4: what the page refuses of a procurement is refused to an agent, and nothing is changed', async () => {
  const fetch = await appAfter('record_cost', makeAgentCost());
  assert.deepEqual(
    [
      await asked(fetch, 'change_cost', FIRST),
      await asked(fetch, 'change_cost', { ...FIRST, project: 'Nowhere' }),
      await asked(fetch, 'change_cost', { ...FIRST, owner: 'ghost' }),
      await asked(fetch, 'change_cost', { ...FIRST, to: '2026-01-01' }),
      await asked(fetch, 'change_cost', { ...FIRST, payments: ['PL-1'] }),
    ],
    [
      'Name at least one field to change',
      'project Nowhere is not on the plan',
      'owner ghost is not on the plan',
      'the last day is not before the first',
      'only a fee names the client payments it was paid for',
    ],
  );
  const { log } = await kept(fetch, 'change_cost', { ...FIRST, title: 'Seats' });
  assert.equal(log.length, 2);
});

test('a workspace that keeps no procurements answers that there are none', async () => {
  const client = await danasPlanClient(makeEmptyPlan(), { role: 'finance' });
  assert.equal(await toldBy(client, 'read_costs'), '{"costs":[]}');
});

test('AC4: a procurement of a project its person does not see is to their agent as one that is not there', async () => {
  const client = await danasClient('propose', { dana: { role: 'finance' } });
  const call = callerOf(client);
  await call('record_cost', makeAgentCost({ project: WEBSITE }));
  await call('record_cost', {
    ...makeAgentCost({ project: WEBSITE }),
    kind: 'fee',
    billing: 'once',
    payments: ['PL-3'],
  });
  await call('remove_cost', { ...FIRST, ...AGREED_BY_DEV });
  await call('remove_cost', { cost: 'CO-002', ...AGREED_BY_DEV });
  await client.setDana({ role: 'finance', access: { areas: { money: 'edit' }, projects: ['elsewhere'] } });
  const [, away] = await call('restore_cost', { ...FIRST, ...AGREED_BY_DEV });
  await client.setDana({ role: 'finance', access: { areas: { money: 'edit' }, projects: [WEBSITE] } });
  const [, unseenPayment] = await call('restore_cost', { cost: 'CO-002', ...AGREED_BY_DEV });
  const [, back] = await call('restore_cost', { ...FIRST, ...AGREED_BY_DEV });
  assert.deepEqual(
    [away, unseenPayment],
    ['No procurement «CO-001» was removed', 'No procurement «CO-002» was removed'],
  );
  assert.partialDeepStrictEqual(back, { cost: { id: 'CO-001', project: WEBSITE } });
});
