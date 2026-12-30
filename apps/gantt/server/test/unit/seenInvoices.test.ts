// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Invoice tasks on the plan a person sees: there with the money area, absent with all that comes with them without it. */
import assert from 'node:assert/strict';
import { readyRole, type GanttPlan, type GanttProject } from '@vikha/domain';
import { test } from 'vitest';
import { planSeen } from '../../src/domain/seen.ts';
import { namedOnInvoiceTasks } from '../../src/domain/seenMoney.ts';
import { makeInvoicedPlan, makeMilestone, makePlanPayment, makeViewer } from '../planning.ts';
import { rightsBy, rightsByEach } from '../rights.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** Every project, the time off, and no money. */
const NO_MONEY: Access = ROLE_TEMPLATES.member;

/** A project of this id and team. */
function makeProject(id: string, team: string[]): GanttProject {
  return { id, name: id, priority: 1, team };
}

/** The people of the plan and those away, as one of this workspace's team sees them. */
function peopleFor(access: Access, person: string | null, team: readonly string[]): string[][] {
  const seen = planSeen(makeInvoicedPlan(), makeViewer(access, person, team));
  return [seen.people.map(({ id }) => id), seen.timeOff.map((away) => away.person)];
}

/** Each task with the tasks it names, the hours by task, and each project's team. */
function tasksOf({ items, worklogs, projects }: GanttPlan): unknown[] {
  return [
    items.map(({ key, parent, epic, blocks }) => [key, parent, epic, blocks]),
    worklogs.map(({ key }) => key),
    projects.map(({ team }) => team),
  ];
}

test('without the money area no invoice task is on the plan, nor its hours, nor its key on another task', () => {
  const expected = [
    [
      ['AC-1', null, null, ['AC-2']],
      ['AC-2', null, null, []],
    ],
    ['AC-1'],
    [['dev-1']],
  ];
  const limited: Access = { ...NO_MONEY, projects: ['site'] };
  assert.deepEqual(
    [NO_MONEY, limited].map((access) => tasksOf(planSeen(makeInvoicedPlan(), makeViewer(access)))),
    [expected, expected],
  );
});

test('a project’s team is without those who hold only its invoice tasks, whatever they hold elsewhere', () => {
  const plan = makeInvoicedPlan({ projects: ['site', 'app'].map((id) => makeProject(id, ['dev-1'])) });
  const invoice = makeMilestone({ key: 'AC-5', project: 'app', assignee: 'dev-1', invoice: true });
  const { projects } = planSeen({ ...plan, items: [...plan.items, invoice] }, makeViewer(NO_MONEY));
  assert.deepEqual(
    projects.map(({ id, team }) => [id, team]),
    [
      ['site', ['dev-1']],
      ['app', []],
    ],
  );
});

test('with the money area to view, the invoice tasks are on the plan as they are', () => {
  const access: Access = { ...NO_MONEY, areas: { ...NO_MONEY.areas, money: 'view' } };
  assert.deepEqual(tasksOf(planSeen(makeInvoicedPlan(), makeViewer(access))), tasksOf(makeInvoicedPlan()));
});

test('without the money area a person only an invoice task names is not on the plan, nor their days away', () => {
  assert.deepEqual(peopleFor(NO_MONEY, null, []), [
    ['dev-1', 'pm-1'],
    ['dev-1', 'pm-1'],
  ]);
});

test('the workspace’s own people and the person themselves are on the plan whatever tasks they hold', () => {
  const everyone = ['dev-1', 'pm-1', 'dev-9'];
  assert.deepEqual(
    [peopleFor(NO_MONEY, null, ['dev-9']), peopleFor(NO_MONEY, 'dev-9', [])],
    [
      [everyone, everyone],
      [everyone, everyone],
    ],
  );
});

test('a colleague who holds nothing on a project but its invoice is not sent to one who sees no payments', () => {
  const plan = makeInvoicedPlan();
  const team = new Set(['dev-1', 'pm-1', 'dev-9']);
  const sentTo = (id: 'member' | 'manager'): string[] => {
    const rights = rightsBy({ ...readyRole(id), id: 'R-1' }, plan, { projects: ['site'] });
    return planSeen(plan, { rights, team }).people.map((one) => one.id);
  };
  assert.deepEqual([sentTo('member').includes('dev-9'), sentTo('manager').includes('dev-9')], [false, true]);
});

test('the team of a project is told of only where its payments are open, whatever its invoices name', () => {
  const plan = makeInvoicedPlan({ projects: [makeProject('site', ['dev-1']), makeProject('app', ['pm-1'])] });
  const rights = rightsByEach([[{ payments: { do: ['see'], whose: 'projects' } }, ['app']]], plan);
  const named = namedOnInvoiceTasks({ ...plan, items: [] }, rights);
  assert.deepEqual([...named], ['dev-1']);
});

test('an invoice’s milestone is not told by a payment of another project to one who sees no payments of its own', () => {
  const projects = [makeProject('site', []), makeProject('app', [])];
  const items = ['AP-8', 'AP-9'].map((key) => makeMilestone({ key, project: 'app', invoice: key === 'AP-8' }));
  const payments = items.map(({ key }) => makePlanPayment({ id: key, epic: key }));
  const plan = makeInvoicedPlan({ projects, items, payments, worklogs: [] });
  const role = { plan: { do: ['see'], whose: 'all' }, payments: { do: ['see'], whose: 'projects' } } as const;
  const seen = planSeen(plan, { rights: rightsByEach([[role, ['site']]], plan), team: new Set() });
  assert.deepEqual(
    [seen.items.map(({ key }) => key), seen.payments?.map(({ epic }) => epic)],
    [['AP-9'], [null, 'AP-9']],
  );
});
