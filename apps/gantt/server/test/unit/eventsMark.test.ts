// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a follower of the plan stands: each event told once, one that comes to light up to a week late still told, at
 * most a page at a time with the rest waiting, and the mark moved to today once all are told.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { caughtUp, eventsAfter, LATE_DAYS } from '../../src/domain/eventsMark.ts';
import type { PlanEvent } from '../../src/domain/planEvents.ts';

/** An event with this id on this day. */
function makeEvent(id: string, at: string): PlanEvent {
  return { id, at, data: {} };
}

test('one caught up has heard the events of the last week and the mark stands on today', () => {
  const events = [makeEvent('a', '2026-11-25'), makeEvent('b', '2026-11-26'), makeEvent('c', '2026-12-03T10:00')];
  assert.deepEqual([LATE_DAYS, caughtUp(events, '2026-12-03')], [7, { day: '2026-12-03', heard: ['b', 'c'] }]);
});

test('an event not heard is told once, then the mark has it', () => {
  const events = [makeEvent('b', '2026-12-02'), makeEvent('c', '2026-12-03T10:00')];
  const first = eventsAfter(events, { day: '2026-12-02', heard: ['b'] }, { today: '2026-12-03', most: 100 });
  const again = eventsAfter(events, first.mark, { today: '2026-12-03', most: 100 });
  assert.deepEqual(
    [first, again.events],
    [{ events: [events[1]], mark: { day: '2026-12-03', heard: ['b', 'c'] }, hasMore: false }, []],
  );
});

test('an event that comes to light a week after its day is still told; one a day older is not', () => {
  const events = [makeEvent('old', '2026-11-25'), makeEvent('late', '2026-11-26')];
  const page = eventsAfter(events, { day: '2026-12-03', heard: [] }, { today: '2026-12-03', most: 100 });
  assert.deepEqual(
    page.events.map((event) => event.id),
    ['late'],
  );
});

test('more events than a page holds: the first ones told, the mark kept on its day, and the rest on the next page', () => {
  const events = [makeEvent('a', '2026-12-01'), makeEvent('b', '2026-12-02'), makeEvent('c', '2026-12-03')];
  const first = eventsAfter(events, { day: '2026-11-30', heard: [] }, { today: '2026-12-03', most: 2 });
  const second = eventsAfter(events, first.mark, { today: '2026-12-03', most: 2 });
  assert.deepEqual(
    [first.events.map((e) => e.id), first.mark, first.hasMore, second.events.map((e) => e.id), second.hasMore],
    [['a', 'b'], { day: '2026-11-30', heard: ['a', 'b'] }, true, ['c'], false],
  );
});

test('exactly a page of events: all told at once, nothing waiting, and the mark on today', () => {
  const events = [makeEvent('a', '2026-12-01'), makeEvent('b', '2026-12-02')];
  const page = eventsAfter(events, { day: '2026-11-30', heard: [] }, { today: '2026-12-03', most: 2 });
  assert.deepEqual([page.hasMore, page.mark], [false, { day: '2026-12-03', heard: ['a', 'b'] }]);
});

test('without a limit every new event is told at once', () => {
  const events = [makeEvent('a', '2026-12-01'), makeEvent('b', '2026-12-02'), makeEvent('c', '2026-12-03')];
  const page = eventsAfter(events, { day: '2026-11-30', heard: [] }, { today: '2026-12-03', most: undefined });
  assert.deepEqual([page.events.map((event) => event.id), page.hasMore], [['a', 'b', 'c'], false]);
});
