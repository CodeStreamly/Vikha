// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The people on the chart: their initials, the people the tasks name beyond the team, and whose a calendar event is.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { people, timeOff } from '../../src/domain/people.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import type { Team } from '../../src/domain/team.ts';
import { makeEmail, makeMember, makeTimeOff } from '../factories.ts';
import { sourcedTasks } from '../support.ts';

/** A team of these members, counted in Kyiv. */
function teamOf(...members: Team['members']): Team {
  return { timezone: 'Europe/Kyiv', members };
}

/** The first fixture task, naming these people. */
function naming(...named: SourcedTask['people']): SourcedTask[] {
  const [first] = sourcedTasks();
  return first === undefined ? [] : [{ ...first, people: named }];
}

test.each([
  ['Dana Kim', 'DK'],
  ['a.novak', 'AN'],
  ['Omar Ali Hassan', 'OA'],
  ['\u{1F642} Smile', '\u{1F642}S'],
  ['.', '?'],
  ['  ', '?'],
])('the initials of %j are %j', (name, short) => {
  assert.deepEqual(people(teamOf(makeMember({ name })), []), [{ id: 'dev-1', name, short, norm: 40 }]);
});

test('people the tasks name beyond the team follow it, by name, at the default norm', () => {
  const tasks = naming({ id: 'ext-2', name: 'Zoe Park' }, { id: 'ext-1', name: 'Ann Lee' });
  assert.deepEqual(people(teamOf(makeMember({ weekHours: 20 })), tasks), [
    { id: 'dev-1', name: 'Dana', short: 'D', norm: 20 },
    { id: 'ext-1', name: 'Ann Lee', short: 'AL', norm: 40 },
    { id: 'ext-2', name: 'Zoe Park', short: 'ZP', norm: 40 },
  ]);
});

test('an event naming nobody is its creator’s, its hours held to their working day', () => {
  const team = teamOf(makeMember({ weekHours: 30, email: makeEmail() }));
  const event = makeTimeOff({ summary: ' Dentist ', creator: makeEmail().toUpperCase(), hours: 7 });
  assert.deepEqual(timeOff(team, people(team, []), [event]), [
    { person: 'dev-1', from: '2026-12-02', to: '2026-12-02', note: 'Dentist', hours: 6 },
  ]);
});

test('an event naming a person outside the team is theirs, and a creator off the chart owns nothing', () => {
  const team = teamOf(makeMember({ email: makeEmail() }));
  const everyone = people(team, naming({ id: 'ext-1', name: 'Ann Lee' })).slice(1);
  const named = makeTimeOff({ summary: 'Off — Ann Lee', hours: 2 });
  const unnamed = makeTimeOff({ summary: 'Off', creator: makeEmail() });
  assert.deepEqual(timeOff(team, everyone, [named, unnamed]), [
    { person: 'ext-1', from: '2026-12-02', to: '2026-12-02', note: 'Off — Ann Lee', hours: 2 },
  ]);
});
