// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the stream of changes ends, whether its events are taken or not: nothing goes on for it after, and what it holds
 * for a page that takes its events late is short.
 *
 * @remarks
 * Called without a socket, as the router answers, on a copy where nobody signs in. A body nobody reads stands for a page
 * that does not take its events: the stream holds its first event until the page does.
 */
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test, vi } from 'vitest';
import { makeApp } from '../../src/interface/http.ts';
import type { Services } from '../../src/interface/services.ts';
import { EventReader, followedOver, movesStreamTimers, type MemoryFeed } from '../changing.ts';
import { folder, KeptReports, services } from '../serving.ts';

movesStreamTimers();

/** A stream opened by a page, the feed that tells it and the services behind it. */
interface Opened {
  readonly answer: Response;
  readonly feed: MemoryFeed;
  readonly over: Services;
}

/** A stream opened by a page on a copy where nobody signs in. */
async function makeOpened(): Promise<Opened> {
  const root = folder();
  const over = await services(root, new KeptReports());
  const { changes, feed } = followedOver(over);
  const app = makeApp({ ...over, changes }, { static: root, hosts: new Set() });
  const asked = new Request('http://127.0.0.1/api/changes', { headers: { Host: '127.0.0.1' } });
  return { answer: await app.fetch(asked), feed, over };
}

/** What goes on for a stream: who follows, the timers, and who waits for the server to close. */
function goingOn({ feed }: Opened): number[] {
  return [feed.followers, vi.getTimerCount(), getEventListeners(feed.closing, 'abort').length];
}

/** The names of the events left in the stream, until it ends within this time. */
async function namesWithin(events: EventReader, time: number): Promise<(string | undefined)[]> {
  const names: (string | undefined)[] = [];
  const all = async (): Promise<void> => {
    for (let event = await events.next(); event !== null; event = await events.next()) names.push(event['event']);
  };
  const ended = all();
  await vi.advanceTimersByTimeAsync(time);
  await ended;
  return names;
}

/** What ends a stream, each by what happens then. */
const ENDS: readonly (readonly [string, (opened: Opened) => unknown])[] = [
  ['its four minutes are over', () => vi.advanceTimersByTimeAsync(140_000)],
  ['the page leaves', ({ answer }) => answer.body?.cancel()],
  ['the server is about to close', ({ feed }) => (feed.end(), null)],
];

for (const [when, end] of ENDS) {
  test(`a stream whose events nobody takes ends when ${when}, and nothing goes on for it`, async () => {
    const opened = await makeOpened();
    await vi.advanceTimersByTimeAsync(100_000);
    const before = goingOn(opened);
    await end(opened);
    await vi.advanceTimersByTimeAsync(0);
    assert.deepEqual(
      [before, goingOn(opened)],
      [
        [1, 2, 1],
        [0, 0, 0],
      ],
    );
  });
}

test('a stream whose events are taken after it ended holds where the person stood and one beat, then its end', async () => {
  const { answer } = await makeOpened();
  await vi.advanceTimersByTimeAsync(240_000);
  assert.deepEqual(await namesWithin(new EventReader(answer), 0), ['now', 'beat']);
});

test('a beat waits until the one before is taken, and then they come as before', async () => {
  const { answer } = await makeOpened();
  await vi.advanceTimersByTimeAsync(100_000);
  const names = await namesWithin(new EventReader(answer), 140_000);
  assert.deepEqual(names, ['now', 'beat', 'beat', 'beat', 'beat', 'beat', 'beat']);
});

test('changes made while nobody takes the events are told as one once they are taken', async () => {
  const { answer, feed, over } = await makeOpened();
  await vi.advanceTimersByTimeAsync(1000);
  for (const [version, motto] of ['One', 'Two', 'Three'].entries()) {
    await over.settings.keep(JSON.stringify({ motto }), version === 0 ? null : version);
    feed.tell('workspace-1');
    await vi.advanceTimersByTimeAsync(1000);
  }
  const events = new EventReader(answer);
  const names = [(await events.next())?.['event'], (await events.next())?.['event']];
  feed.end();
  assert.deepEqual([names, await events.next()], [['now', 'changed'], null]);
});

test('a change being read when the server is about to close is still told, then the stream ends', async () => {
  const { answer, feed, over } = await makeOpened();
  const events = new EventReader(answer);
  await events.next();
  const reading = Promise.withResolvers<null>();
  const kept = { settings: { motto: 'Ship it' }, version: 1 };
  const read = vi.spyOn(over.settings, 'read').mockImplementationOnce(() => reading.promise.then(() => kept));
  feed.tell('workspace-1');
  await vi.waitFor(() => {
    assert.equal(read.mock.calls.length, 1);
  });
  feed.end();
  reading.resolve(null);
  assert.deepEqual([(await events.next())?.['event'], await events.next()], ['changed', null]);
});
