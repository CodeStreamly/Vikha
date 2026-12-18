// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan's events over `/mcp`, through the SDK's own client on MCP 2026-07-28: the kinds an agent may follow are
 * listed, a change another agent records is told by poll and by push, once, and a cursor the copy did not give
 * starts from now as a gap; a subscription without a verified client is refused, and an event the SDK drops is
 * reported.
 */
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import {
  EventsClientExtension,
  type EventOccurrence,
  type EventSubscription,
} from '@modelcontextprotocol/client/ext/events';
import { test } from 'vitest';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { planEventsExtension } from '../../src/interface/agentEvents.ts';
import { agentServer } from '../../src/interface/agentTools.ts';
import { app, tool, type Fetch } from '../agent.ts';
import { keyedTransport } from '../asking.ts';
import { makeAgentCost, makeAgentReceipt } from '../factories.ts';
import { makeEmptyPlan, makePlanPayment } from '../planning.ts';
import { PlanEventsService } from '../../src/application/planEvents.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** The events side of a client of the app at `/mcp`, holding the copy's key. */
async function eventsClient(fetch: Fetch): Promise<EventsClientExtension> {
  const events = new EventsClientExtension();
  const client = new Client(
    { name: 'Lumen Works agent', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } }, extensions: [events] },
  );
  await client.connect(keyedTransport(fetch));
  return events;
}

/** The events of a subscription, one at a time. */
async function* eventsOf<T>(subscription: AsyncIterable<T, unknown, undefined>): AsyncGenerator<T, void, undefined> {
  for await (const event of subscription) yield event;
}

/** The first event of a subscription, and its cursor once that event is done with; the subscription ended. */
async function firstOf<T>(subscription: EventSubscription<T>): Promise<[EventOccurrence & { data: T }, string | null]> {
  const loop = eventsOf(subscription);
  const first = await loop.next();
  if (first.done === true) throw new Error('the subscription ended before its first event');
  const waiting = loop.next();
  const { cursor } = subscription;
  await subscription.cancel();
  await waiting.catch((error: unknown) => error);
  return [first.value, cursor];
}

/** The cursor of a poll subscription started now, the subscription ended. */
async function startNow(events: EventsClientExtension, name: string): Promise<string | null> {
  const started = await events.subscribe({ name, delivery: 'poll' });
  const { cursor } = started;
  await started.cancel();
  return cursor;
}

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
        ...{ summary: 'Agent: received 100 EUR on 2026-12-02', comment: 'from the bank statement', by: 'dev-1' },
      },
      'payment.received:PL-1:1',
      [],
    ],
  );
});

test('a procurement another agent adds while a push stream is open is pushed to it', { timeout: 20_000 }, async () => {
  const fetch = await app();
  const events = await eventsClient(fetch);
  const pushed = await events.subscribe({ name: 'procurement.added', delivery: 'push' });
  await tool(fetch, 'record_cost', makeAgentCost());
  const mode = pushed.deliveryMode;
  const [told] = await firstOf(pushed);
  assert.deepEqual(
    [mode, told.name, told.data['title'], told.data['by']],
    ['push', 'procurement.added', 'Design seats', 'dev-1'],
  );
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
  const events = planEventsExtension(served, () => undefined);
  const caller = { mayPropose: false, isOwner: false, entry: new URL('http://127.0.0.1/mcp') };
  const handler = createMcpHandler(() => agentServer(served, caller, [events]));
  const following = await eventsClient((request) => handler.fetch(request));
  await assert.rejects(following.subscribe({ name: 'milestone.late', delivery: 'poll' }), {
    message: 'The plan’s events are followed by a verified client',
  });
});

test('an event the SDK drops as not of its kind is reported as the agent entry’s error', async () => {
  const reports = new KeptReports();
  const plan = makeEmptyPlan({ payments: [makePlanPayment({ dueByContract: '2026-12' })] });
  const clock = { today: () => '2026-12-03', minute: () => '2026-12-03T20:15' };
  const planEvents = new PlanEventsService({ plans: { last: async () => ({ plan, notes: [] }) }, clock });
  const events = await eventsClient(await app(undefined, { planEvents, reporter: reports }));
  const cursor = Buffer.from('2026-11-01', 'utf8').toString('base64url');
  const following = await events.subscribe({ name: 'payment.due', delivery: 'poll', cursor });
  await following.cancel();
  assert.deepEqual(
    reports.reports.map(([error, context]) => [String(error), context]),
    [
      [
        "Error: event 'payment.due': dropped an event whose data does not match payloadSchema: due: Invalid ISO date",
        { source: 'mcp' },
      ],
    ],
  );
});
