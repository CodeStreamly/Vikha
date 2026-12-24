// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The factories of `test/calendars.ts`: whom they name, what a reading knows, and what the store in memory keeps. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeCalendar, makeCalendarSources, makeCalendarTeam, makeReading, MemoryTakenEvents } from '../calendars.ts';
import { makeTimeOff } from '../factories.ts';
import { makeKeptTimeOff, makeTimeOffChange, MemoryTimeOff } from '../timeOff.ts';

test('the team is Dana, called Danka too, and Pat of half a week, and a reading knows both and nothing kept', () => {
  const { members } = makeCalendarTeam();
  assert.deepEqual(
    members.map(({ id, name, weekHours, aliases }) => [id, name, weekHours, aliases]),
    [
      ['dev-1', 'Dana', 40, ['Danka']],
      ['pm-1', 'Pat', 20, []],
    ],
  );
  const { people, kept, before, at } = makeReading();
  assert.deepEqual(
    people.map(({ id, norm }) => [id, norm]),
    [
      ['dev-1', 40],
      ['pm-1', 20],
    ],
  );
  assert.deepEqual([kept, before, at, makeReading({ before: null }).before], [[], [], '2026-12-03T14:05', null]);
});

test('a calendar holds the events it is given, and its workspace has never read it', async () => {
  const { calendar, taken, timeOff } = makeCalendarSources(makeCalendar(makeTimeOff()));
  const known = [await taken.taken(calendar.key), await timeOff.all()];
  assert.deepEqual([calendar.key, await calendar.events(), known], ['team-calendar', [makeTimeOff()], [null, []]]);
});

test('the store in memory adds the time off that begins with an event, and only names the one kept already', async () => {
  const timeOff = new MemoryTimeOff();
  const store = new MemoryTakenEvents(timeOff);
  const begun = { off: makeKeptTimeOff(), step: { ...makeTimeOffChange('timeOff.ask'), at: '2026-12-03T14:05' } };
  const [first, second] = [
    { event: 'a', person: 'dev-1' },
    { event: 'b', person: 'dev-1' },
  ];
  await store.take('team-calendar', [{ ...first, off: begun }]);
  await store.take('team-calendar', [{ ...second, off: 'kept-already' }]);
  assert.deepEqual([(await timeOff.all()).length, await store.taken('team-calendar')], [1, [first, second]]);
});
