// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools at work: what an agent records the page shows, by `Agent`, and what the page would refuse comes
 * back as a tool error with the page's message.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { app, CALLED, result, tool, type Fetch } from '../agent.ts';
import { askingClient, called } from '../asking.ts';
import { makeAgentCost, makeAgentReceipt } from '../factories.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MemoryPayments } from '../support.ts';

/** The payments as `read_payments` and the page's plan give them: id, receipts and their log. */
const PAYMENTS = z.object({
  payments: z.array(
    z.object({
      id: z.string(),
      received: z.array(z.unknown()),
      log: z.array(z.unknown()).optional(),
    }),
  ),
});

/** The procurements as `read_costs` gives them. */
const COSTS = z.object({
  costs: z.array(z.object({ title: z.string(), note: z.string(), log: z.array(z.record(z.string(), z.string())) })),
});

/** The page's plan, read as the page reads it, narrowed to its payments. */
async function pagePayments(fetch: Fetch): Promise<z.infer<typeof PAYMENTS>['payments']> {
  const answer = await fetch(new Request('http://127.0.0.1/api/plan', { headers: { Host: '127.0.0.1' } }));
  return PAYMENTS.parse(z.object({ plan: z.unknown() }).parse(await answer.json()).plan).payments;
}

test('a receipt an agent records is on the page at the NBU rate, logged for its person as the agent’s', async () => {
  const fetch = await app();
  await tool(fetch, 'record_receipt', makeAgentReceipt());
  const shown = (await pagePayments(fetch)).find((p) => p.id === 'PL-1');
  const receipt = { date: '2026-12-02', amount: 100, rate: 1.15, rateSource: 'nbu' };
  assert.deepEqual(
    [shown?.received.at(-1), shown?.log?.at(-1)],
    [
      receipt,
      {
        at: '2026-12-03T20:15',
        by: 'dev-1',
        agent: 'Agent',
        action: 'receipt.add',
        summary: 'received 100 EUR on 2026-12-02',
        comment: 'from the bank statement',
        receipt: { before: null, after: { ...receipt, currency: 'EUR' } },
      },
    ],
  );
});

test('a receipt in dollars is kept as sent, with its invoice and no rate', async () => {
  const fetch = await app();
  await tool(fetch, 'record_receipt', makeAgentReceipt({ payment: 'PL-5', invoice: '7' }));
  const shown = (await pagePayments(fetch)).find((p) => p.id === 'PL-5');
  assert.deepEqual(shown?.received.at(-1), { date: '2026-12-02', amount: 100, invoice: '7' });
});

test('a receipt on an invoice the payment does not have is refused with the reason, and nothing is kept', async () => {
  const fetch = await app();
  const before = await pagePayments(fetch);
  const sent = makeAgentReceipt({ payment: 'PL-5', invoice: 'INV-7' });
  const called = CALLED.extend({ isError: z.boolean() }).parse(
    await result(fetch, 'tools/call', { name: 'record_receipt', arguments: sent }),
  );
  assert.deepEqual([called.isError, called.content[0]?.text], [true, '2026-12-02: the payment has no invoice INV-7']);
  assert.deepEqual(await pagePayments(fetch), before);
});

test('before any payment is imported, a receipt names a payment that is not there', async () => {
  const fetch = await app(undefined, {}, new MemoryPayments());
  const called = CALLED.extend({ isError: z.boolean() }).parse(
    await result(fetch, 'tools/call', { name: 'record_receipt', arguments: makeAgentReceipt() }),
  );
  assert.deepEqual([called.isError, called.content[0]?.text], [true, 'No payment «PL-1» among those that may be seen']);
});

test('a rate the agent gives is kept as a manual one', async () => {
  const fetch = await app();
  await tool(fetch, 'record_receipt', makeAgentReceipt({ rate: 1.1 }));
  const shown = (await pagePayments(fetch)).find((p) => p.id === 'PL-1');
  assert.deepEqual(shown?.received.at(-1), { date: '2026-12-02', amount: 100, rate: 1.1, rateSource: 'manual' });
});

test('what the page would refuse comes back as a tool error with its message, and nothing is kept', async () => {
  const fetch = await app();
  const errors = CALLED.extend({ isError: z.boolean() });
  const refusal = async (name: string, args: object): Promise<[boolean, string | undefined]> => {
    const called = errors.parse(await result(fetch, 'tools/call', { name, arguments: args }));
    return [called.isError, called.content[0]?.text];
  };
  const answers = [
    await refusal('record_receipt', makeAgentReceipt({ payment: 'NOPE-1' })),
    await refusal('record_receipt', makeAgentReceipt({ by: 'nobody' })),
  ];
  const kept = (await pagePayments(fetch)).find((p) => p.id === 'PL-1')?.received.length;
  assert.deepEqual(
    [answers, kept],
    [
      [
        [true, 'No payment «NOPE-1» among those that may be seen'],
        [true, 'who enters it is not a person of the plan'],
      ],
      1,
    ],
  );
});

test('a procurement an agent records is read back, logged for its person as the agent’s', async () => {
  const fetch = await app();
  await tool(fetch, 'record_cost', makeAgentCost());
  const costs = COSTS.parse(JSON.parse(await tool(fetch, 'read_costs'))).costs;
  assert.deepEqual(
    costs.map((c) => [c.title, c.note, c.log.map((line) => [line['by'], line['agent'], line['summary']])]),
    [['Design seats', '', [['dev-1', 'Agent', 'added Design seats']]]],
  );
});

test('the rate and the version an agent reads are the ones the page reads', async () => {
  const fetch = await app();
  const rate: unknown = JSON.parse(await tool(fetch, 'read_rate', { date: '2026-12-01', currency: 'EUR' }));
  const updates = z.object({ current: z.string() }).parse(JSON.parse(await tool(fetch, 'read_updates')));
  const page = await fetch(
    new Request('http://127.0.0.1/api/rates?date=2026-12-01&currency=EUR', { headers: { Host: '127.0.0.1' } }),
  );
  assert.deepEqual([rate, updates.current], [await page.json(), '1.4.0']);
});

test('the payments an agent reads are the page’s, with those the chart could not place', async () => {
  const fetch = await app();
  const read = z
    .object({ payments: PAYMENTS.shape.payments, unplaced: z.array(z.object({ id: z.string() })) })
    .parse(JSON.parse(await tool(fetch, 'read_payments')));
  assert.deepEqual([read.payments, read.unplaced.map((p) => p.id)], [await pagePayments(fetch), ['PL-3']]);
});

test('before any payment is imported, an agent reads no payments and no procurements', async () => {
  const fetch = await app(undefined, {}, new MemoryPayments());
  const read: unknown[] = [JSON.parse(await tool(fetch, 'read_payments')), JSON.parse(await tool(fetch, 'read_costs'))];
  assert.deepEqual(read, [{ payments: [], unplaced: [] }, { costs: [] }]);
});

test('an update the person confirms is still refused on a copy updated by command, as Settings refuses it', async () => {
  const asking = await askingClient(await app(), { form: {} }, { action: 'accept', content: { confirm: true } });
  assert.deepEqual(await called(asking, 'start_update', { version: '1.5.0' }), [
    'this copy is updated by command, in its folder: bash upgrade.sh 1.5.0',
    true,
  ]);
});

test('with no tracker connected an agent’s refresh answers with the plan as it is kept, and reports nothing', async () => {
  const reporter = new KeptReports();
  const fetch = await app(undefined, { reporter });
  const [plan, brought] = [await tool(fetch, 'refresh_plan'), await tool(fetch, 'refresh_plan', { answer: 'summary' })];
  const kept: unknown = JSON.parse(await tool(fetch, 'read_plan'));
  assert.deepEqual(
    [JSON.parse(plan), z.object({ sinceLastRead: z.unknown() }).parse(JSON.parse(brought)), reporter.reports],
    [kept, { sinceLastRead: { added: 0, changed: 0, removed: 0 } }, []],
  );
});

test('with no tracker connected the page’s Refresh is still told that there is none', async () => {
  const fetch = await app();
  const page = await fetch(
    new Request('http://127.0.0.1/api/refresh', { method: 'POST', headers: { Host: '127.0.0.1' } }),
  );
  const { reason } = z.object({ reason: z.string() }).parse(await page.json());
  assert.deepEqual([page.status, reason], [409, 'not-connected']);
});

test('a refresh the tracker cannot answer is refused with the reason and reported', async () => {
  const reporter = new KeptReports();
  const { plan } = await services(folder(), reporter);
  const down = Object.assign(plan, { refresh: () => Promise.reject(new Error('the tracker did not answer')) });
  const called = CALLED.extend({ isError: z.boolean() }).parse(
    await result(await app(undefined, { reporter, plan: down }), 'tools/call', { name: 'refresh_plan', arguments: {} }),
  );
  assert.deepEqual(
    [called.isError, called.content[0]?.text, reporter.reports.map(([, context]) => context)],
    [true, 'The refresh failed: the tracker did not answer', [{ source: 'mcp' }]],
  );
});
