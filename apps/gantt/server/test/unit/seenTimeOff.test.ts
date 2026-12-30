// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who sees whose time off, and how much of it (#423): a person their own whole, one who may edit time off everybody's,
 * a colleague only that somebody is away.
 *
 * @remarks
 * Dana (`dev-1`) has time off from the team's calendar approved by Pat (`pm-1`) and more days waiting; Lee (`dev-9`) was
 * declined; the team's list marks Pat away.
 */
import assert from 'node:assert/strict';
import type { AccessLevel, GanttPlan, TimeOffEntry } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { makeDayAway, makeEmptyPlan, makePeopleAway, makeViewer } from '../planning.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** Dana's approved time off, asked for by an event of the team's calendar, with the step it was approved by. */
const APPROVED = makeKeptTimeOff({
  id: 'approved',
  source: 'calendar',
  state: 'approved',
  by: 'pm-1',
  log: [{ ...makeTimeOffChange('timeOff.approve', { by: 'pm-1' }), at: '2026-12-03T14:05' }],
});

/** Dana's days that wait, and Lee's that were declined. */
const [WAITING, DECLINED] = [
  makeKeptTimeOff({ id: 'waiting' }),
  makeKeptTimeOff({ id: 'declined', person: 'dev-9', state: 'declined', reason: 'We ship', by: 'pm-1' }),
];

/** What the team's list says of Pat. */
const READ = makeDayAway({ person: 'pm-1', note: 'Pat - dentist' });

/** The plan with all of it. */
function makeAwayPlan(): GanttPlan {
  const { people } = makePeopleAway(['dev-1', 'pm-1', 'dev-9']);
  return makeEmptyPlan({ people, timeOff: [READ, APPROVED, WAITING, DECLINED] });
}

/** A member with this look at the time off area, and at the load too when it is none. */
function makeLooking(timeOff: AccessLevel, projects: Access['projects'] = 'all'): Access {
  const { areas } = ROLE_TEMPLATES.member;
  return { projects, areas: { ...areas, timeOff, ...(timeOff === 'none' && { load: 'none' as const }) } };
}

/** The time off one with this access sees, being this person. */
function seenBy(access: Access, person: string | null): TimeOffEntry[] {
  return planSeen(makeAwayPlan(), makeViewer(access, person)).timeOff;
}

test('AC5: a colleague sees that somebody is away and nothing more, and not what waits, was declined or where it came from', () => {
  const { person, from, to, hours } = APPROVED;
  const kept = { id: 'approved', person, from, to };
  assert.deepEqual(seenBy(makeLooking('view'), null), [
    { ...READ, note: '' },
    { ...kept, hours, note: '' },
  ]);
});

test('AC1 AC3: a person sees their own whole, what waits and why it was declined, whatever their rights', () => {
  assert.deepEqual(seenBy(makeLooking('none'), 'dev-1'), [APPROVED, WAITING]);
  assert.deepEqual(seenBy(makeLooking('none'), 'dev-9'), [DECLINED]);
  assert.deepEqual(seenBy(makeLooking('view'), 'dev-9'), [
    { ...READ, note: '' },
    seenBy(makeLooking('view'), null)[1],
    DECLINED,
  ]);
});

test('AC5: one who may edit time off sees everybody’s whole', () => {
  assert.deepEqual(seenBy(makeLooking('edit'), null), makeAwayPlan().timeOff);
});

test('AC5: with neither the time off nor the load nobody else’s days are sent; with the load, that they are away', () => {
  const loadAlone = { ...makeLooking('none'), areas: { ...makeLooking('none').areas, load: 'view' as const } };
  assert.deepEqual(
    [seenBy(makeLooking('none'), null), seenBy(loadAlone, null)],
    [[], seenBy(makeLooking('view'), null)],
  );
});

test('AC3: one limited to a project is told who decided on their own time off, and nobody else is added', () => {
  const people = (person: string): string[] =>
    planSeen(makeAwayPlan(), makeViewer(makeLooking('view', ['site']), person)).people.map(({ id }) => id);
  assert.deepEqual([people('dev-1'), people('dev-9')], [['dev-1', 'pm-1'], ['dev-9']]);
});
