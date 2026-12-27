// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The people on the chart: their initials, the people the tasks name beyond the team, and the days the team's list
 * marks away.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { daysAway, people } from '../../src/domain/people.ts';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import type { Team } from '../../src/domain/team.ts';
import { makeMember } from '../factories.ts';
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

test('a person one task names by their id alone keeps the name another gives them, whichever comes last', () => {
  const [bare, named] = [
    { id: 'ext-1', name: 'ext-1' },
    { id: 'ext-1', name: 'Ann Lee' },
  ];
  const shown = [[bare], [bare, named], [named, bare]].map((said) => people(teamOf(), naming(...said))[0]?.name);
  assert.deepEqual(shown, ['ext-1', 'Ann Lee', 'Ann Lee']);
});

test("the days the team's list marks away are of the people of the chart, by the first day, then the person", () => {
  const dana = makeMember({
    away: [
      ['2026-12-24', '2026-12-26'],
      ['2026-12-10', '2026-12-10'],
    ],
  });
  const team = teamOf(dana, makeMember({ id: 'pm-1', away: [['2026-12-10', '2026-12-11']] }));
  const off = { note: 'Day off', hours: null };
  const [first, second] = [
    { person: 'dev-1', from: '2026-12-10', to: '2026-12-10', ...off },
    { person: 'pm-1', from: '2026-12-10', to: '2026-12-11', ...off },
  ];
  const everyone = people(team, naming({ id: 'ext-1', name: 'Ann Lee' }));
  assert.deepEqual(daysAway(team, everyone), [
    first,
    second,
    { person: 'dev-1', from: '2026-12-24', to: '2026-12-26', ...off },
  ]);
  assert.deepEqual(daysAway(team, everyone.slice(1)), [second]);
});
