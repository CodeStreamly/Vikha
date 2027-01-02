// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What one who is not sent some of the work reads of it: its hours the same on the page, in a file and as an agent
 * asks for one project, and no problem that rests on a task they are not sent being not there, or being unknown.
 */
import assert from 'node:assert/strict';
import type { GanttItem, GanttPlan, RoleRows, Worklog } from '@vikha/domain';
import { test } from 'vitest';
import { readPlan, wholePlan } from '../../src/application/planReading.ts';
import type { PlanAsk } from '../../src/domain/planAsk.ts';
import { exported } from '../../src/domain/exporting.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeSeedTeam } from '../copying.ts';
import { makeCheckDecision } from '../decisions.ts';
import { makeWorkspaceView } from '../exporting.ts';
import { makeEmptyPlan, makeMilestone } from '../planning.ts';
import { rightsByEach } from '../rights.ts';
import { askerWith } from '../savers.ts';

/** To see all of a kind, and one's own alone. */
const [ALL, OWN] = [{ do: ['see'], whose: 'projects' } as const, { do: ['see'], whose: 'own' } as const];

/** A task of the site in work in the week of 30 Nov 2026, Omar's unless said. */
function makeTask(over: Partial<GanttItem>): GanttItem {
  return makeMilestone({ type: 'task', start: '2026-11-30', due: '2026-12-04', assignee: 'omar', ...over });
}

/** Omar's hours on a task on 1 Dec 2026. */
function makeHours(key: string, hours: number): Worklog {
  return { person: 'omar', date: '2026-12-01', hours, key };
}

/** The site and the app with this work in them, Omar and Dana on both. */
function makeWorked(over: Partial<GanttPlan>): GanttPlan {
  const team = ['omar', 'dana'];
  return makeEmptyPlan({
    people: team.map((id) => ({ id, name: id, short: id, norm: 40 })),
    projects: ['site', 'app'].map((id) => ({ id, name: id, priority: 1, team })),
    ...over,
  });
}

/** What the plan is read from on 3 Dec 2026. */
function sourcesOf(plan: GanttPlan) {
  return {
    plans: { last: () => Promise.resolve({ plan, notes: [] }) },
    copy: { held: () => makeKeptWorkspace(), team: async () => teamFrom(makeSeedTeam()) },
    clock: { today: () => '2026-12-03' },
    settings: { read: () => Promise.resolve(null) },
  };
}

/** Omar's own task on the site and Dana's, on which he logged 12 hours, and his hours on a task of the app. */
function makeLoggedElsewhere(): GanttPlan {
  const items = [
    makeTask({ key: 'AC-1' }),
    makeTask({ key: 'AC-2', assignee: 'dana' }),
    makeTask({ key: 'AC-3', project: 'app', assignee: 'dana' }),
  ];
  return makeWorked({ items, worklogs: [makeHours('AC-2', 12), makeHours('AC-3', 3)] });
}

/** Omar's rights by these ticks on every project. */
function omarBy(can: RoleRows, plan: GanttPlan): Rights {
  return rightsByEach([[can, 'all']], plan, 'omar');
}

/** The hours in the file of a project (null: of the workspace) and whose they are. */
function hoursInFile(rights: Rights, project: string | null): unknown[] {
  const from = { plan: makeLoggedElsewhere(), view: makeWorkspaceView(), madeBy: '1.4.0', madeAt: '2026-12-03T20:15' };
  const { plan } = exported(from, { rights, team: new Set(['omar', 'dana']) }, project);
  return [plan.worklogs.map(({ key, hours }) => [key, hours]), plan.people.some(({ id }) => id === 'omar')];
}

/** The hours an agent of theirs reads by this ask. */
async function hoursRead(rights: Rights, ask: PlanAsk): Promise<unknown[]> {
  const { plan } = await readPlan(sourcesOf(makeLoggedElsewhere()), ask, askerWith(rights));
  return plan.worklogs.map(({ key, hours }) => [key, hours]);
}

test('one’s own hours on a colleague’s task are in the file of its project as in the workspace’s, and in no other’s', () => {
  const rights = omarBy({ tasks: OWN }, makeLoggedElsewhere());
  assert.deepEqual(
    [null, 'site', 'app'].map((project) => hoursInFile(rights, project)),
    [
      [
        [
          ['AC-2', 12],
          ['AC-3', 3],
        ],
        true,
      ],
      [[['AC-2', 12]], true],
      [[['AC-3', 3]], true],
    ],
  );
});

test('an agent that asks for a project reads the hours on its tasks its person is not sent, and by a person or a day none', async () => {
  const rights = omarBy({ tasks: OWN }, makeLoggedElsewhere());
  const asked = [{}, { projects: ['site'] }, { people: ['omar'] }, { projects: ['site'], from: '2026-12-01' }];
  assert.deepEqual(await Promise.all(asked.map((ask) => hoursRead(rights, ask))), [
    [
      ['AC-2', 12],
      ['AC-3', 3],
    ],
    [['AC-2', 12]],
    [],
    [],
  ]);
});

/** To see every task but the invoices, everybody's load and the costs. */
const NO_PAYMENTS: RoleRows = { plan: ALL, load: ALL, people: ALL, costs: ALL };

/** The rules and whom each is of, as told of this plan to Omar by these ticks, or to who sees the payments too. */
async function toldOf(plan: GanttPlan, can: RoleRows | null): Promise<unknown[]> {
  const rights = omarBy(can ?? { ...NO_PAYMENTS, payments: ALL }, plan);
  const { problems } = await wholePlan(sourcesOf(plan), askerWith(rights));
  return problems.map(({ rule, key, person }) => [rule, key ?? person]);
}

/** Omar's 38 hours in the app and 12 on an invoice of the site, the check of the norm switched off for these projects. */
function makeOverBySite(off: readonly string[]): GanttPlan {
  const work = { estimate: 38, spent: 38 };
  return makeWorked({
    items: [
      makeTask({ key: 'AC-3', project: 'app', ...work }),
      makeTask({ key: 'AC-9', invoice: true, due: '2026-12-31' }),
    ],
    worklogs: [makeHours('AC-3', 38), makeHours('AC-9', 12)],
    checks: off.map((project) => makeCheckDecision({ rule: 'overNorm', project })),
  });
}

test('a week over the norm by a project the check is off for is told to nobody, sent the task of those hours or not', async () => {
  const told = [makeOverBySite(['site']), makeOverBySite([])].flatMap((plan) => [
    toldOf(plan, null),
    toldOf(plan, NO_PAYMENTS),
  ]);
  const over = [['overNorm', 'omar']];
  assert.deepEqual(await Promise.all(told), [[], [], over, over]);
});

test('that every sub-task is done is told only to one who is sent the whole project’s work', async () => {
  const under = { type: 'subtask', parent: 'AC-1', estimate: 1 } as const;
  const done = { cat: 'done', status: 'Done', closed: '2026-12-02' } as const;
  const parent = makeTask({ key: 'AC-1', due: '2026-12-31' });
  const plans = [
    [parent, makeTask({ key: 'AC-2', ...under, ...done }), makeTask({ key: 'AC-3', ...under, assignee: 'dana' })],
    [parent, makeTask({ key: 'AC-2', ...under, ...done })],
  ].map((items) => makeWorked({ items }));
  const told = plans.flatMap((plan) => [toldOf(plan, null), toldOf(plan, { tasks: OWN })]);
  assert.deepEqual(await Promise.all(told), [[], [], [['parentMismatch', 'AC-1']], []]);
});
