// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The hours one without the load area sees: each task's as one sum of nobody on its first day, their own as logged;
 * whoever only logged hours is not named to one limited to some projects, and no problem says who logged them.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type GanttPlan, type Worklog } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { problemsSeen } from '../../src/domain/seenProblems.ts';
import { makeEmptyPlan, makeMilestone, makeViewer } from '../planning.ts';

/** Hours of this person on the sub-task. */
function makeLog(person: string, date: string, hours: number): Worklog {
  return { person, date, hours, key: 'AC-1' };
}

/** Dana's sub-task on the site, with an hour of Dana's and eight of Omar's and Lina's. */
function makeLogged(): GanttPlan {
  const people = ['dana', 'omar', 'lina'].map((id) => ({ id, name: id, short: id, norm: 40 }));
  const task = { type: 'subtask', cat: 'progress', status: 'In Progress', assignee: 'dana', estimate: 9 } as const;
  const worklogs = [
    makeLog('omar', '2026-12-02', 5),
    makeLog('dana', '2026-12-02', 1),
    makeLog('lina', '2026-12-01', 2),
    makeLog('omar', '2026-12-03', 1),
  ];
  return makeEmptyPlan({ people, items: [makeMilestone(task)], worklogs });
}

/** The owner's rights with this load, over these projects. */
function makeAccess(load: Access['areas']['load'], projects: Access['projects'] = 'all'): Access {
  return { projects, areas: { ...ROLE_TEMPLATES.owner.areas, load } };
}

/** The problems one with this load is told. */
function told(load: Access['areas']['load']): string[] {
  const viewer = makeViewer(makeAccess(load));
  const on = { today: '2026-12-03', settings: null };
  return problemsSeen(planSeen(makeLogged(), viewer), viewer, on).map(({ rule }) => rule);
}

test('without the load area a task’s hours are one sum on its first day, of nobody', () => {
  assert.deepEqual(planSeen(makeLogged(), makeViewer(makeAccess('none'))).worklogs, [makeLog('', '2026-12-01', 9)]);
});

test('without the load area a person’s own hours stay as logged, apart from everybody else’s', () => {
  assert.deepEqual(planSeen(makeLogged(), makeViewer(makeAccess('none'), 'omar')).worklogs, [
    makeLog('omar', '2026-12-02', 5),
    makeLog('omar', '2026-12-03', 1),
    makeLog('', '2026-12-01', 3),
  ]);
});

test('with the load area every hour says whose it is and when', () => {
  assert.deepEqual(planSeen(makeLogged(), makeViewer(makeAccess('view'))).worklogs, makeLogged().worklogs);
});

test('without the load area one limited to the site is not told who only logged hours on it', () => {
  const people = (load: Access['areas']['load']): string[] =>
    planSeen(makeLogged(), makeViewer(makeAccess(load, ['site']))).people.map(({ id }) => id);
  assert.deepEqual([people('none'), people('view')], [['dana'], ['dana', 'omar', 'lina']]);
});

test('hours logged by another than the assignee are a problem told only with the load area', () => {
  assert.deepEqual([told('none'), told('view')], [[], ['hoursElsewhere']]);
});
