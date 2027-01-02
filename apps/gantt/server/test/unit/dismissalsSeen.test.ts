// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whom a problem said not to be one is told to: whoever sees everything, and whoever finds the same in their own plan.
 *
 * @remarks
 * The owner says it of every problem here, and the plan is read on 3 Dec 2026.
 */
import assert from 'node:assert/strict';
import {
  factsOfProblem,
  openProblems,
  ROLE_KINDS,
  type Dismissal,
  type GanttItem,
  type GanttPlan,
  type Problem,
  type Role,
} from '@vikha/domain';
import { test } from 'vitest';
import { wholePlan, type PlanFound } from '../../src/application/planReading.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeDismissed } from '../decisions.ts';
import {
  makeAreasAccess,
  makeDayAway,
  makeEmptyPlan,
  makeMilestone,
  makePeopleAway,
  makePlanPayment,
} from '../planning.ts';
import { rightsBy, rightsTo } from '../rights.ts';
import { askerWith } from '../savers.ts';

/** The rights over the site alone, over everything but one area, and over everything. */
const [SITE, NO_MONEY, NO_DAYS_OFF, NO_LOAD, WHOLE] = [
  rightsTo(makeAreasAccess({}, ['site'])),
  rightsTo(makeAreasAccess({ money: 'none' })),
  rightsTo(makeAreasAccess({ timeOff: 'none' })),
  rightsTo(makeAreasAccess({ load: 'none' })),
  rightsTo(makeAreasAccess()),
];

/** The rights to see everything on every project but the procurements, by a role of the workspace's own. */
function withoutCosts(): Rights {
  const open = ROLE_KINDS.filter(({ id }) => id !== 'costs');
  const can: Role['can'] = Object.fromEntries(open.map(({ id }) => [id, { do: ['see'], whose: 'projects' }]));
  return rightsBy({ id: 'reader', name: 'Reader', can }, makePlan([makeTask()]));
}

/** The plan as one with these rights opens it. */
function openedBy(plan: GanttPlan, rights: Rights): Promise<PlanFound> {
  const copy = { held: () => makeKeptWorkspace(), team: async () => teamFrom(makeSeedTeam()) };
  const plans = { last: () => Promise.resolve({ plan, notes: [] }) };
  const sources = {
    plans,
    copy,
    clock: { today: () => '2026-12-03' },
    settings: { read: () => Promise.resolve(null) },
  };
  return wholePlan(sources, askerWith(rights));
}

/** The word that this problem is not one, by Lee (`dev-9`), who is on no task. */
function makeSaid(problem: Problem, over: Partial<Dismissal> = {}): Dismissal {
  const { id, rule, project = null } = problem;
  return makeDismissed({ id, rule, project, facts: factsOfProblem(problem), by: 'dev-9', ...over });
}

/** The plan with every problem the owner finds in it said not to be one. */
async function settled(plan: GanttPlan): Promise<GanttPlan> {
  const { problems } = await openedBy(plan, WHOLE);
  return { ...plan, dismissed: problems.map((one) => makeSaid(one)) };
}

/** The problems one with these rights is told were said not to be ones, and those left on their list. */
async function readBy(plan: GanttPlan, rights: Rights): Promise<{ told: string[]; left: string[] }> {
  const { plan: seen, problems } = await openedBy(plan, rights);
  const left = openProblems(problems, seen);
  return { told: (seen.dismissed ?? []).map(({ id }) => id), left: left.map(({ id }) => id) };
}

/** The site and the app with these tasks, Dana and Lee, 40 hours a week each, and this beside them. */
function makePlan(items: GanttItem[], over: Partial<GanttPlan> = {}): GanttPlan {
  return makeEmptyPlan({
    people: makePeopleAway(['dev-1', 'dev-9']).people,
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team: [] })),
    items,
    ...over,
  });
}

/** A task of the site, not begun, with no days and nobody on it. */
function makeTask(over: Partial<GanttItem> = {}): GanttItem {
  const bare = { type: 'task', cat: 'todo', status: 'To Do', start: null, due: null } as const;
  return makeMilestone({ key: 'AC-2', ...bare, ...over });
}

/** The site's milestone, finished, with these tasks open under it. */
function makeFinished(open: readonly Partial<GanttItem>[]): GanttPlan {
  const milestone = makeMilestone({ cat: 'done', status: 'Done' });
  return makePlan([
    milestone,
    ...open.map((one, at) => makeTask({ key: `AC-${String(at + 2)}`, epic: 'AC-1', ...one })),
  ]);
}

/** The site's task that ends six days after the milestone of the app it is under. */
function makeLateUnderApp(): GanttPlan {
  const milestone = makeMilestone({ key: 'AC-9', project: 'app', due: '2026-12-14' });
  return makePlan([milestone, makeTask({ epic: 'AC-9', due: '2026-12-20' })]);
}

/** Dana's fifty hours on the site in the week of 14 Dec 2026, of which she is away for two days. */
function makeWeekAway(): GanttPlan {
  const week = { start: '2026-12-14', due: '2026-12-18', assignee: 'dev-1', estimate: 50 };
  const { projects } = makePlan([]);
  return makePlan([makeTask(week)], {
    projects: projects.map((one) => ({ ...one, team: ['dev-1'] })),
    timeOff: [makeDayAway({ from: '2026-12-15', to: '2026-12-16' })],
  });
}

/** The problems of Dana's week: her days away in it, and her hours over what is left of it. */
const [AWAY, OVER] = ['dayOff:AC-2:dayOffMany', 'overNorm:dev-1:20801'];

test('one whose own plan has the same problem on the same facts is told, also where it counts more than it names', async () => {
  const plan = await settled(makeFinished([{}, {}, {}, {}, {}]));
  const read = await Promise.all([SITE, NO_MONEY, NO_DAYS_OFF, NO_LOAD, WHOLE].map((rights) => readBy(plan, rights)));
  assert.deepEqual(read, Array(5).fill({ told: ['epicDoneOpen:AC-1'], left: [] }));
});

test('a record that counts a task its reader is not sent is not told, and their own problem stays with them', async () => {
  const [ofApp, invoice] = [
    await settled(makeFinished([{}, {}, { project: 'app' }])),
    await settled(makeFinished([{}, {}, { invoice: true }])),
  ];
  const own = { told: [], left: ['epicDoneOpen:AC-1'] };
  assert.deepEqual([await readBy(ofApp, SITE), await readBy(invoice, NO_MONEY)], [own, own]);
});

test('a record that rests on another project’s milestone is not told to one who does not see that project', async () => {
  const plan = await settled(makeLateUnderApp());
  const both = { told: ['afterMilestone:AC-2', 'noAssignee:AC-2'], left: [] };
  assert.deepEqual([await readBy(plan, SITE), await readBy(plan, WHOLE)], [{ told: [], left: [] }, both]);
});

test('the days away and the shorter week they leave are told to one who sees the time off or the load they rest on', async () => {
  const plan = await settled(makeWeekAway());
  const neither = rightsTo(makeAreasAccess({ timeOff: 'none', load: 'none' }));
  const read = await Promise.all([NO_DAYS_OFF, NO_LOAD, SITE, neither].map((rights) => readBy(plan, rights)));
  assert.deepEqual(read, [
    { told: [AWAY, OVER], left: [] },
    { told: [AWAY], left: [] },
    { told: [AWAY, OVER], left: [] },
    { told: [], left: [] },
  ]);
});

test('a payment’s record goes only with the payment', async () => {
  const payments = [makePlanPayment({ project: 'app', epic: null, task: null })];
  const plan = await settled(makePlan([], { payments, finance: { reporting: 'EUR', rates: {}, paidShare: 0.95 } }));
  const read = await Promise.all([SITE, NO_MONEY, NO_LOAD].map((rights) => readBy(plan, rights)));
  const none = { told: [], left: [] };
  assert.deepEqual(read, [none, none, { told: ['payUnconfirmed:P-1'], left: [] }]);
});

test('what is no longer found is told only to one who sees everything', async () => {
  const gone = makeDismissed({ id: 'dayOff:AC-2', rule: 'dayOff', facts: 'date=2026-12-08;n=2;person=dev-1' });
  const plan = makePlan([makeTask()], { dismissed: [gone] });
  const told = await Promise.all(
    [WHOLE, SITE, NO_LOAD, withoutCosts()].map(async (rights) => (await readBy(plan, rights)).told),
  );
  assert.deepEqual(told, [['dayOff:AC-2'], [], [], []]);
});

test('a problem brought back by a word its reader is not told is on their list, whatever was said of it before', async () => {
  const plan = makeFinished([{}, {}, { project: 'app' }]);
  const [[own], [whole]] = [(await openedBy(plan, SITE)).problems, (await openedBy(plan, WHOLE)).problems];
  assert.ok(own !== undefined && whole !== undefined);
  const back = makeSaid(whole, { returned: true, at: '2026-12-03T15:00' });
  const read = await readBy({ ...plan, dismissed: [makeSaid(own), makeSaid(whole), back] }, SITE);
  assert.deepEqual(read, { told: [], left: ['epicDoneOpen:AC-1'] });
});

test('whoever said it comes with the record by name alone, and does not come without it', async () => {
  const plans = [await settled(makeFinished([{}])), await settled(makeFinished([{ project: 'app' }]))];
  const people = await Promise.all(plans.map(async (plan) => (await openedBy(plan, SITE)).plan.people));
  assert.deepEqual(people, [[{ ...makePeopleAway(['dev-9']).people[0], nameOnly: true }], []]);
});

test('one told of no decision finds a problem off their list, with no word that somebody took it off', async () => {
  const outside = rightsTo(makeAreasAccess({ people: 'none', chart: 'view', money: 'none' }));
  assert.deepEqual(await readBy(await settled(makeFinished([{}])), outside), { told: [], left: [] });
});

test('a plan nobody decided about comes with no word of decisions', async () => {
  assert.equal('dismissed' in (await openedBy(makeFinished([{}]), SITE)).plan, false);
});
