// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Following the plan's events as an MCP client does: a subscription's first event, its cursor, and how it ends. */
import type {
  EventOccurrence,
  EventsClientExtension,
  EventSubscription,
} from '@modelcontextprotocol/client/ext/events';

/** The events of a subscription, one at a time. */
async function* eventsOf<T>(subscription: AsyncIterable<T, unknown, undefined>): AsyncGenerator<T, void, undefined> {
  for await (const event of subscription) yield event;
}

/** The first event of a subscription, and its cursor once that event is done with; the subscription ended. */
export async function firstOf<T>(
  subscription: EventSubscription<T>,
): Promise<[EventOccurrence & { data: T }, string | null]> {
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
export async function startNow(events: EventsClientExtension, name: string): Promise<string | null> {
  const started = await events.subscribe({ name, delivery: 'poll' });
  const { cursor } = started;
  await started.cancel();
  return cursor;
}

/** What ends a subscription: the error its next event rejects with; fails when it yields an event or ends quietly. */
export async function endOf<T>(subscription: EventSubscription<T>): Promise<unknown> {
  const next = await eventsOf(subscription)
    .next()
    .then(
      (step) => new Error(step.done === true ? 'the subscription ended quietly' : 'the subscription yielded an event'),
      (error: unknown) => ({ ended: error }),
    );
  if (next instanceof Error) throw next;
  return next.ended;
}
