// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who a plan names: whose its records are, and whoever its histories say changed or decided something. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttItem, GanttPlan } from '../src/plan.ts';
import type { GanttProject } from '../src/project.ts';
import { authorsIn, peopleHolding, withAuthors } from '../src/peopleNamed.ts';
import { makeLink } from './links.ts';
import {
  makeCardBy,
  makeCost,
  makeLogged,
  makeMoved,
  makePayment,
  makePerson,
  makePlan,
  makeTimeOff,
  makeUnplaced,
  makeWork,
  makeWorklog,
} from './plans.ts';

/** The site, called «App» till Renata renamed it. */
function makeSite(): GanttProject {
  const before = { name: 'App', code: null, formerNames: [], step: 0 };
  const log = [{ ...makeLogged('project.edit', 'renamer'), before }];
  return { ...{ id: 'site', name: 'Site', priority: 1 }, team: ['member'], log };
}

/** A plan where each place that may hold a person holds another one. */
function makeNamingPlan(): GanttPlan {
  const said = { rule: 'overdue', project: null, at: '2026-12-03T14:05', comment: 'agreed' };
  return makePlan({
    people: [makePerson({ id: 'idle' }), makePerson({ id: 'carded', card: makeCardBy('carder') })],
    timeOff: [makeTimeOff({ person: 'away' }), makeTimeOff({ log: [makeLogged('timeOff.approve', 'decider')] })],
    projects: [makeSite()],
    items: [makeWork({ assignee: 'assignee', history: [makeMoved('mover')] })],
    links: [makeLink({ by: 'linker' })],
    worklogs: [makeWorklog({ person: 'logger' })],
    payments: [makePayment({ log: [makeLogged('receipt.add', 'receiver')] }), makePayment()],
    unplaced: [makeUnplaced({ log: [makeLogged('receipt.add', 'finder')] }), makeUnplaced()],
    costs: [makeCost({ owner: 'owner', log: [makeLogged('cost.add', 'buyer')] })],
    checks: [{ ...said, on: false, by: 'switcher' }],
    dismissed: [{ ...said, id: 'overdue:AC-1', facts: '', returned: false, by: 'dismisser' }],
  });
}

test('a plan’s records are of its projects’ teams, assignees, owners and whoever logged hours', () => {
  assert.deepEqual([...peopleHolding(makeNamingPlan())], ['member', 'assignee', 'logger', 'owner']);
});

test('a plan’s histories name whoever changed, linked or decided anything it holds, a card and a time off too', () => {
  const authors = [
    'mover',
    'linker',
    'receiver',
    'finder',
    'buyer',
    'renamer',
    'decider',
    'carder',
    'switcher',
    'dismisser',
  ];
  assert.deepEqual([...authorsIn(makeNamingPlan())], authors);
});

test('a plan without money names the people of its work, and an empty one nobody', () => {
  const plans = [makePlan({ items: [makeWork()] }), makePlan()];
  assert.deepEqual(
    plans.map((plan) => [[...peopleHolding(plan)], [...authorsIn(plan)]]),
    [
      [['dana'], []],
      [[], []],
    ],
  );
});

test('one already on the plan whom a history names too stays as they are', () => {
  const own = makePerson({ id: 'mover', norm: 30, card: makeCardBy('carder') });
  const plan = makePlan({ people: [own], items: [makeWork({ history: [makeMoved('mover')] })] });
  const { people } = withAuthors(plan, [makePerson({ id: 'mover', norm: 20 })], ({ id }) => makePerson({ id }));
  assert.deepEqual(people, [own]);
});

test('whoever a history names joins the people a plan has, as an author is shown, in the order everybody is in', () => {
  const everybody = ['finder', 'idle', 'carded', 'stranger'].map((id) => makePerson({ id, norm: 30 }));
  const { people } = withAuthors(makeNamingPlan(), everybody, ({ id }) => makePerson({ id, norm: 40 }));
  assert.deepEqual(people, [
    makePerson({ id: 'finder', norm: 40 }),
    makePerson({ id: 'idle' }),
    makePerson({ id: 'carded', card: makeCardBy('carder') }),
  ]);
});

test('a task kept in Vikha names its owner among whose it is, and who made it, spoke on it or held it back among the authors', () => {
  const at = '2026-12-03T14:05';
  const comments = [{ id: 'c-1', at, by: 'speaker', text: 'Ready?' }];
  const made = { by: 'maker', at, comment: null };
  const item = makeWork({ assignee: null, owner: 'accountable', comments, made, agentsBy: { by: 'holder', at } });
  const plan = makePlan({ items: [item] });
  assert.deepEqual(
    [[...peopleHolding(plan)], [...authorsIn(plan)]],
    [
      [null, 'accountable'],
      ['speaker', 'maker', 'holder'],
    ],
  );
});

test('whom a task was given to, and who answered for it, are named by its history, before a change and after it', () => {
  const made = { by: 'mover', at: '2026-12-03T14:05' };
  const history: GanttItem['history'] = [
    { field: 'assignee', from: 'first', to: 'second', ...made },
    { field: 'owner', from: null, to: 'third', ...made },
    { field: 'title', from: 'Cart', to: 'Pay', ...made },
  ];
  const plan = makePlan({ items: [makeWork({ history })] });
  assert.deepEqual([...authorsIn(plan)], ['mover', 'first', 'second', 'third']);
});
