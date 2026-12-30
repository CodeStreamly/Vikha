// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The problems one person is told: those of the plan as they see it, on the day asked and by the shared settings, a
 * week over the norm only with the load area.
 */
import assert from 'node:assert/strict';
import type { GanttPlan, RoleRows, Settings } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { problemsSeen } from '../../src/domain/seenProblems.ts';
import { makeEmptyPlan, makeMilestone, makePlanPayment, makeViewer, viewerOver } from '../planning.ts';
import { rightsByEach } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** Dana, 40 hours a week, and two projects, the site and the app, with this in them. */
function makeTwoProjects(over: Partial<GanttPlan>): GanttPlan {
  return makeEmptyPlan({
    people: [{ id: 'dev-1', name: 'Dana', short: 'D', norm: 40 }],
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    ...over,
  });
}

/** Person `dev-1`'s 50 hours in the week of 7 Dec 2026 on the site, a late task of the app's, and its late payment. */
function makeTroubled(): GanttPlan {
  const week = { start: '2026-12-07', due: '2026-12-11', assignee: 'dev-1', estimate: 50 };
  return makeTwoProjects({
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
  const whole = makeTroubled();
  const viewer = viewerOver(whole, makeViewer(access));
  return problemsSeen(planSeen(whole, viewer), viewer, { today, settings, whole }).map(({ id }) => id);
}

/** The app's open milestone two days past its day, and three tasks of the site's under it: running, not begun, and Dana's. */
function makeAcross(): GanttPlan {
  const work = { type: 'task', epic: 'AC-9', start: null, due: null, cat: 'todo', status: 'To Do' } as const;
  return makeTwoProjects({
    items: [
      makeMilestone({ key: 'AC-9', project: 'app', cat: 'progress', due: '2026-12-01' }),
      makeMilestone({ ...work, key: 'AC-1', cat: 'progress', status: 'In Progress' }),
      makeMilestone({ ...work, key: 'AC-2' }),
      makeMilestone({ ...work, key: 'AC-3', assignee: 'dev-1' }),
    ],
  });
}

/** What one with this access is told on 3 Dec 2026 of work nobody is assigned to and of work overdue: which and why. */
function toldAcross(access: Access): string[] {
  const whole = makeAcross();
  const viewer = viewerOver(whole, makeViewer(access));
  return problemsSeen(planSeen(whole, viewer), viewer, { today: '2026-12-03', settings: null, whole })
    .filter(({ rule }) => rule === 'noAssignee' || rule === 'overdue')
    .map(({ key, msg }) => `${key ?? ''} ${msg}`);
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

test('one who does not see a milestone’s project is told nothing of its day, only that running work is nobody’s', () => {
  assert.deepEqual(
    [toldAcross(ROLE_TEMPLATES.owner), toldAcross(makeAccess({}, ['site']))],
    [
      [
        'AC-9 overdue',
        'AC-1 noOneRunning',
        'AC-1 overdueByMs',
        'AC-2 noOnePast',
        'AC-2 overdueByMs',
        'AC-3 overdueByMs',
      ],
      ['AC-1 noOneRunning'],
    ],
  );
});

test('work somebody is assigned to is never told as nobody’s, whatever of the people one is let see', () => {
  const least = { load: 'none', money: 'none', rates: 'none', settings: 'none' } as const;
  const told = toldAcross(makeAccess(least));
  assert.deepEqual(
    told.filter((one) => one.startsWith('AC-3')),
    ['AC-3 overdueByMs'],
  );
});

/** Whether one with these ticks on the site is asked for the task that bills its milestone, which the plan holds or not. */
function isBillAsked(can: RoleRows, isThere: boolean): boolean {
  const milestone = makeMilestone({ key: 'AC-1', cat: 'progress', status: 'In Progress' });
  const bill = makeMilestone({ key: 'AC-2', type: 'task', invoice: true });
  const plan = makeTwoProjects({
    taskUrlBase: 'https://tasks.example/',
    items: [milestone, ...(isThere ? [bill] : [])],
    finance: { reporting: 'EUR', rates: {}, paidShare: 0.95 },
    payments: [makePlanPayment({ epic: 'AC-1', task: isThere ? 'AC-2' : null })],
  });
  const ground = { people: [{ id: 'dev-1' }], projects: [{ id: 'site', team: [] }] };
  const viewer = { rights: rightsByEach([[can, ['site']]], ground), team: new Set<string>() };
  const problems = problemsSeen(planSeen(plan, viewer), viewer, { today: '2026-12-03', settings: null, whole: plan });
  return problems.some(({ rule }) => rule === 'noInvoiceTask');
}

test('no task to bill a milestone by is said only where every task of the project is sent', () => {
  const all = { do: ['see'], whose: 'projects' } as const;
  const own = { do: ['see'], whose: 'own' } as const;
  const roles: RoleRows[] = [
    { payments: all },
    { payments: all, tasks: own },
    { payments: all, tasks: all },
    { payments: all, plan: all },
  ];
  assert.deepEqual(
    roles.map((can) => [isBillAsked(can, false), isBillAsked(can, true)]),
    [
      [false, false],
      [false, false],
      [true, false],
      [true, false],
    ],
  );
});

/** The milestones Dana, with these ticks on the site, is told are behind: ten hours of hers run in hers, two hundred of others are done or not. */
function toldOfValue(can: RoleRows, isOthersDone: boolean): string[] {
  const work = { type: 'task', epic: 'AC-1', start: '2026-11-02', due: '2026-12-01' } as const;
  const others = isOthersDone ? ({ cat: 'done', status: 'Done', closed: '2026-11-30' } as const) : {};
  const plan = makeTwoProjects({
    items: [
      makeMilestone({ assignee: 'dev-1' }),
      makeMilestone({ ...work, key: 'AC-2', assignee: 'dev-1', estimate: 10 }),
      makeMilestone({ ...work, ...others, key: 'AC-3', estimate: 200 }),
    ],
  });
  const viewer = { rights: rightsByEach([[can, ['site']]], plan, 'dev-1'), team: new Set(['dev-1']) };
  const problems = problemsSeen(planSeen(plan, viewer), viewer, { today: '2026-12-03', settings: null, whole: plan });
  return problems.filter(({ rule }) => rule === 'lowEvm').map(({ key }) => key ?? '');
}

test('a milestone behind its plan is said by all of its work alone, never by the part one is sent', () => {
  const own = { do: ['see'], whose: 'own' } as const;
  const all = { do: ['see'], whose: 'projects' } as const;
  assert.deepEqual(
    [own, all].map((tasks) => [toldOfValue({ tasks }, true), toldOfValue({ tasks }, false)]),
    [
      [[], []],
      [[], ['AC-1']],
    ],
  );
});

test('the problems are of the day asked, whichever day the plan was built', () => {
  assert.deepEqual(told(makeAccess({ load: 'none', money: 'none' }), '2026-12-12'), ['overdue:AC-1', 'overdue:AC-2']);
});

test('a project Settings runs without end is asked for no milestone day, and no project for a charter', () => {
  const plan = {
    ...makeTroubled(),
    payments: [],
    items: [makeMilestone({ due: null }), makeMilestone({ key: 'AC-2', type: 'task', assignee: 'dev-1' })],
  };
  const [viewer, today] = [makeViewer(ROLE_TEMPLATES.member), '2026-12-03'];
  const kept = [null, { deadlines: { site: 'ongoing' } }];
  assert.deepEqual(
    kept.map((settings) => problemsSeen(plan, viewer, { today, settings, whole: plan }).map(({ rule }) => rule)),
    [['noMilestoneDate'], []],
  );
});

test('the shared settings decide: a project switched off, a load limit raised', () => {
  assert.deepEqual(told(ROLE_TEMPLATES.owner, '2026-12-03', { hiddenProjects: ['app'], loadOver: 130 }), []);
});

/** The rules, each with the task it names, that Dana with these ticks on these projects is told of over this plan. */
function toldTo(plan: GanttPlan, rows: Parameters<typeof rightsByEach>[0], cut = planSeen): string[] {
  const viewer = { rights: rightsByEach(rows, plan, 'dev-1'), team: new Set<string>() };
  const by = { today: '2026-12-03', settings: null, whole: plan };
  return problemsSeen(cut(plan, viewer), viewer, by).map(({ rule, key = '' }) => `${rule} ${key}`);
}

test('money that is late is told with the payments, also where the task it is billed by is not told whole', () => {
  const plan = makeTwoProjects({
    items: [
      makeMilestone({ key: 'AC-2', type: 'task', cat: 'done' }),
      makeMilestone({ key: 'AC-3', type: 'subtask', parent: 'AC-2', assignee: 'dev-1', cat: 'done' }),
    ],
    finance: { reporting: 'EUR', rates: {}, paidShare: 0.95 },
    payments: [makePlanPayment({ task: 'AC-2' })],
  });
  const own: RoleRows = {
    payments: { do: ['see'], whose: 'projects' },
    tasks: { do: ['see'], whose: 'own' },
  };
  assert.deepEqual(toldTo(plan, [[own, ['site']]]), ['payUnconfirmed AC-2']);
});

/** Dana's open task of the site over a done sub-task of hers and another of nobody's, done or not. */
function makeOver(isOtherDone: boolean): GanttPlan {
  const done = { cat: 'done', status: 'Done' } as const;
  const under = { type: 'subtask', parent: 'AC-1', due: null } as const;
  return makeTwoProjects({
    items: [
      makeMilestone({ type: 'task', cat: 'progress', assignee: 'dev-1', due: null }),
      makeMilestone({ ...under, ...done, key: 'AC-2', assignee: 'dev-1' }),
      makeMilestone({ ...under, ...(isOtherDone ? done : { cat: 'todo' }), key: 'AC-3' }),
    ],
  });
}

test('a task is said to be open over sub-tasks all done by all of them alone, never by those one is sent', () => {
  const reaches = ['own', 'projects'] as const;
  assert.deepEqual(
    reaches.map((whose) =>
      [true, false].map((isOtherDone) =>
        toldTo(makeOver(isOtherDone), [[{ tasks: { do: ['see'], whose } }, ['site']]]).filter((one) =>
          one.startsWith('parentMismatch'),
        ),
      ),
    ),
    [
      [[], []],
      [['parentMismatch AC-1'], []],
    ],
  );
});

test('a project is said to have no charter only to one who sees the work of that project, not of another', () => {
  const plan = makeTwoProjects({
    charters: [],
    items: [
      makeMilestone({ key: 'AC-1', type: 'task', project: 'app', cat: 'done', assignee: 'dev-1' }),
      makeMilestone({ key: 'AC-2', type: 'task', project: 'site', cat: 'done', assignee: 'dev-1' }),
    ],
  });
  const see: RoleRows = { plan: { do: ['see'], whose: 'projects' } };
  const own: RoleRows = { tasks: { do: ['see'], whose: 'own' } };
  const kept: typeof planSeen = (whole, viewer) => ({ ...planSeen(whole, viewer), charters: [] });
  assert.deepEqual(
    [
      toldTo(plan, [[see, 'all']], kept),
      toldTo(
        plan,
        [
          [see, ['site']],
          [own, ['app']],
        ],
        kept,
      ),
    ],
    [['charterMissing ', 'charterMissing '], ['charterMissing ']],
  );
});
