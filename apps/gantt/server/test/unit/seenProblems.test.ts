// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems one person is told: those of the plan as they see it, on the day asked and by the shared settings, a
 * week over the norm only with the load area.
 */
import assert from 'node:assert/strict';
import { ROLE_TEMPLATES, type Access, type GanttPlan, type Settings } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { problemsSeen } from '../../src/domain/seenProblems.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment, makeViewer } from '../planning.ts';

/** Person `dev-1`'s 50 hours in the week of 7 Dec 2026 on the site, a late task of the app's, and its late payment. */
function makeTroubled(): GanttPlan {
  const week = { start: '2026-12-07', due: '2026-12-11', assignee: 'dev-1', estimate: 50 };
  return makeEmptyPlan({
    people: [{ id: 'dev-1', name: 'Dana', short: 'D', norm: 40 }],
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items: [
      makeMilestone({ type: 'task', cat: 'todo', status: 'To Do', ...week }),
      makeMilestone({ key: 'AC-2', type: 'task', cat: 'todo', project: 'app', due: '2026-12-02' }),
    ],
    finance: { reporting: 'EUR', rates: {}, paidShare: 0.95 },
    payments: [makePlanPayment({ project: 'app' })],
  });
}

/** The ids of the problems one with this access is told on this day. */
function told(access: Access, today = '2026-12-03', settings: Settings | null = null): string[] {
  const viewer = makeViewer(access);
  return problemsSeen(planSeen(makeTroubled(), viewer), viewer, { today, settings }).map(({ id }) => id);
}

/** The owner's access with these areas changed. */
function makeAccess(areas: Partial<Access['areas']>, projects: Access['projects'] = 'all'): Access {
  return { projects, areas: { ...ROLE_TEMPLATES.owner.areas, ...areas } };
}

test('AC1: one who sees everything is told every problem', () => {
  assert.deepEqual(told(ROLE_TEMPLATES.owner), ['overdue:AC-2', 'overNorm:dev-1:20794', 'payUnconfirmed:P-1']);
});

test('AC1: one limited to the site is told nothing of the app, its task or its payment, nor how many there are', () => {
  assert.deepEqual(told(makeAccess({}, ['site'])), ['overNorm:dev-1:20794']);
});

test('AC1: one without the money area is told of no payment; one without the load area, of no week over the norm', () => {
  assert.deepEqual(
    [
      told(makeAccess({ money: 'none' })),
      told(makeAccess({ load: 'none' })),
      told(makeAccess({ load: 'view' })).length,
    ],
    [['overdue:AC-2', 'overNorm:dev-1:20794'], ['overdue:AC-2', 'payUnconfirmed:P-1'], 3],
  );
});

test('the problems are of the day asked, whichever day the plan was built', () => {
  assert.deepEqual(told(makeAccess({ load: 'none', money: 'none' }), '2026-12-12'), ['overdue:AC-1', 'overdue:AC-2']);
});

test('a project Settings runs without end is asked for no milestone day, and no project for a charter', () => {
  const plan = {
    ...makeTroubled(),
    payments: [],
    items: [makeMilestone({ due: null }), makeMilestone({ key: 'AC-2', type: 'task' })],
  };
  const [viewer, today] = [makeViewer(ROLE_TEMPLATES.member), '2026-12-03'];
  const kept = [null, { deadlines: { site: 'ongoing' } }];
  assert.deepEqual(
    kept.map((settings) => problemsSeen(plan, viewer, { today, settings }).map(({ rule }) => rule)),
    [['noMilestoneDate'], []],
  );
});

test('the shared settings decide: a project switched off, a load limit raised', () => {
  assert.deepEqual(told(ROLE_TEMPLATES.owner, '2026-12-03', { hiddenProjects: ['app'], loadOver: 130 }), []);
});
