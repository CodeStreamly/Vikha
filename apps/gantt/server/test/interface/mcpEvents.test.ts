// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan's events over `/mcp`, through the SDK's own client on MCP 2026-07-28: the kinds an agent may follow are
 * listed, a change another agent records is told by poll and by push, once, and a cursor the copy did not give
 * starts from now as a gap; a subscription without a verified client is refused, and an event the SDK drops is
 * reported.
 */
import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { planEventsExtension } from '../../src/interface/agentEvents.ts';
import { agentServer } from '../../src/interface/agentTools.ts';
import { oneWorkspace } from '../../src/interface/requestWorkspace.ts';
import { app, makeCaller, tool } from '../agent.ts';
import { openKeptCopy } from '../copying.ts';
import { eventsClient } from '../asking.ts';
import { firstOf, skipWaits, startNow } from '../following.ts';
import { makeAgentCost, makeAgentReceipt } from '../factories.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment } from '../planning.ts';
import { PlanEventsService } from '../../src/application/planEvents.ts';
import { MemorySettings } from '../memorySettings.ts';
import { folder, KeptReports, services } from '../serving.ts';

afterEach(() => {
  vi.useRealTimers();
});

test('the events an agent may follow are listed with their delivery by poll and push, no webhook', async () => {
  const events = await eventsClient(await app());
  const listed = await events.list();
  assert.deepEqual(
    listed.events.map((event) => [event.name, event.delivery]),
    [
      ['milestone.moved', ['poll', 'push']],
      ['milestone.late', ['poll', 'push']],
      ['payment.received', ['poll', 'push']],
      ['payment.due', ['poll', 'push']],
      ['procurement.added', ['poll', 'push']],
      ['person.over_capacity', ['poll', 'push']],
    ],
  );
});

test('a receipt another agent records is told by poll once, from the cursor of the moment before', async () => {
  const fetch = await app();
  const events = await eventsClient(fetch);
  const cursor = await startNow(events, 'payment.received');
  await tool(fetch, 'record_receipt', makeAgentReceipt());
  const gaps: (string | null)[] = [];
  const onGap = (gap: string | null): void => {
    gaps.push(gap);
  };
  const resumed = await events.subscribe({ name: 'payment.received', delivery: 'poll', cursor, onGap });
  const [told, after] = await firstOf(resumed);
  await tool(fetch, 'record_receipt', makeAgentReceipt({ amount: 40, comment: 'second' }));
  const later = await events.subscribe({ name: 'payment.received', delivery: 'poll', cursor: after, onGap });
  const [second] = await firstOf(later);
  assert.deepEqual(
    [told.eventId, told.data, second.eventId, gaps],
    [
      'payment.received:PL-1:0',
      {
        ...{ payment: 'PL-1', title: 'Launch payment', project: 'acmewebsite', currency: 'EUR' },
        ...{ summary: 'received 100 EUR on 2026-12-02', comment: 'from the bank statement' },
        ...{ by: 'dev-1', agent: 'Agent' },
      },
      'payment.received:PL-1:1',
      [],
    ],
  );
});

test('a procurement another agent adds while a push stream is open is pushed to it within half a minute, not sooner', async () => {
  skipWaits();
  const fetch = await app();
  const events = await eventsClient(fetch);
  const pushed = await events.subscribe({ name: 'procurement.added', delivery: 'push' });
  await tool(fetch, 'record_cost', makeAgentCost());
  const [mode, heard] = [pushed.deliveryMode, vi.fn<() => void>()];
  const first = firstOf(pushed).then(([event]) => (heard(), event));
  await vi.advanceTimersByTimeAsync(29_000);
  const early = heard.mock.calls.length;
  await vi.advanceTimersByTimeAsync(1_000);
  const told = await first;
  assert.deepEqual(
    [mode, early, told.name, told.data['title'], told.data['by']],
    ['push', 0, 'procurement.added', 'Design seats', 'dev-1'],
  );
});

test('AC3: a subscription names its workspace as a call does, and one the client is not in is refused', async () => {
  const events = await eventsClient(await app());
  const following = { name: 'milestone.late', delivery: 'poll' } as const;
  const named = await events.subscribe({ ...following, arguments: { workspace: 'acme' } });
  await named.cancel();
  await assert.rejects(events.subscribe({ ...following, arguments: { workspace: 'lumen' } }), {
    message:
      'This client does not work in the workspace "lumen". Nothing was done. It works in acme ("Acme"). ' +
      'A person adds a workspace in Settings → Connections.',
  });
});

test('a cursor the copy did not give starts from now and is told as a gap', async () => {
  const events = await eventsClient(await app());
  const gaps: (string | null)[] = [];
  const resumed = await events.subscribe({
    name: 'payment.due',
    delivery: 'poll',
    cursor: 'not-a-cursor',
    onGap: (cursor) => gaps.push(cursor),
  });
  await resumed.cancel();
  assert.deepEqual([gaps.length, gaps[0] === resumed.cursor], [1, true]);
});

test('a subscription that reaches the events without the client the route verified is refused', async () => {
  const served = await services(folder(), new KeptReports());
  const events = planEventsExtension(oneWorkspace(served), () => undefined);
  const caller = makeCaller({ mayPropose: false, isOwner: false });
  const handler = createMcpHandler(() =>
    agentServer([{ services: served, caller, noteUse: () => Promise.resolve() }], [events]),
  );
  const following = await eventsClient((request) => handler.fetch(request));
  await assert.rejects(following.subscribe({ name: 'milestone.late', delivery: 'poll' }), {
    message: 'The plan’s events are followed by a verified client',
  });
});

test('an event the SDK drops as not of its kind is reported as the agent entry’s error', async () => {
  const reports = new KeptReports();
  const plan = makeEmptyPlan({ payments: [makePlanPayment({ dueByContract: '2026-12' })] });
  const clock = { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' };
  const { copy } = await openKeptCopy();
  const sources = { plans: { last: async () => ({ plan, notes: [] }) }, copy, clock, settings: new MemorySettings() };
  const planEvents = new PlanEventsService(sources);
  const events = await eventsClient(await app(undefined, { planEvents, reporter: reports }));
  const cursor = Buffer.from('2026-11-01', 'utf8').toString('base64url');
  const following = await events.subscribe({ name: 'payment.due', delivery: 'poll', cursor });
  await following.cancel();
  assert.deepEqual(
    reports.reports.map(([error, context]) => [String(error), context]),
    [
      [
        "Error: event 'payment.due': dropped an event whose data does not match payloadSchema: due: Invalid ISO date, byContract: Invalid ISO date",
        { source: 'mcp' },
      ],
    ],
  );
});

test('a person over capacity and a payment come due on its expected day are told with the data their kinds carry, no day by contract agreed', async () => {
  const work = makeMilestone({
    key: 'AC-2',
    type: 'task',
    assignee: 'dana',
    start: '2026-12-07',
    due: '2026-12-11',
    estimate: 50,
  });
  const people = [{ id: 'dana', name: 'Dana', short: 'D', norm: 40 }];
  const payments = [makePlanPayment({ epic: 'AC-1', termsDays: 3, dueByContract: null })];
  const plan = makeEmptyPlan({ items: [makeMilestone({ due: '2026-11-30' }), work], people, payments });
  const clock = { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' };
  const { copy } = await openKeptCopy();
  const sources = { plans: { last: async () => ({ plan, notes: [] }) }, copy, clock, settings: new MemorySettings() };
  const events = await eventsClient(await app(undefined, { planEvents: new PlanEventsService(sources) }));
  const cursor = Buffer.from('2026-12-01', 'utf8').toString('base64url');
  const [over] = await firstOf(await events.subscribe({ name: 'person.over_capacity', delivery: 'poll', cursor }));
  const [due] = await firstOf(await events.subscribe({ name: 'payment.due', delivery: 'poll', cursor }));
  assert.deepEqual(
    [over.data, [due.data['due'], due.data['basis'], due.data['byContract'], due.data['owed']]],
    [{ person: 'dana', name: 'Dana', week: '2026-12-07', hours: 50, norm: 40 }, ['2026-12-03', 'forecast', null, 1000]],
  );
});
