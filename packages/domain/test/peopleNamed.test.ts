// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who a plan names: each place a record of it holds a person, and nobody only the list of people or a day away does. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { GanttProject } from '../src/project.ts';
import { peopleNamed } from '../src/peopleNamed.ts';
import {
  makeCost,
  makeLogged,
  makeMoved,
  makePayment,
  makePerson,
  makePlan,
  makeTimeOff,
  makeWork,
  makeWorklog,
} from './plans.ts';

/** The site, called «App» till Renata renamed it. */
function makeSite(): GanttProject {
  const before = { name: 'App', code: null, formerNames: [], step: 0 };
  const log = [{ ...makeLogged('project.edit', 'renamer'), before }];
  return { ...{ id: 'site', name: 'Site', priority: 1 }, team: ['member'], log };
}

test('a plan names its projects’ teams, assignees, owners and whoever logged hours or changed anything', () => {
  const plan = makePlan({
    people: [makePerson({ id: 'idle' })],
    timeOff: [makeTimeOff({ person: 'away' })],
    projects: [makeSite()],
    items: [makeWork({ assignee: 'assignee', history: [makeMoved('mover')] })],
    worklogs: [makeWorklog({ person: 'logger' })],
    payments: [makePayment({ log: [makeLogged('receipt.add', 'receiver')] }), makePayment()],
    costs: [makeCost({ owner: 'owner', log: [makeLogged('cost.add', 'buyer')] })],
  });
  const named = ['member', 'assignee', 'mover', 'logger', 'owner', 'receiver', 'buyer', 'renamer'];
  assert.deepEqual([...peopleNamed(plan)], named);
});

test('a plan names whoever decided about its problems', () => {
  const said = { rule: 'overdue', project: null, at: '2026-12-03T14:05', comment: 'agreed' };
  const dismissed = [{ ...said, id: 'overdue:AC-1', facts: '', returned: false, by: 'dismisser' }];
  const plan = makePlan({ checks: [{ ...said, on: false, by: 'switcher' }], dismissed });
  assert.deepEqual([...peopleNamed(plan)], ['switcher', 'dismisser']);
});

test('a plan without money names the people of its work, and an empty one nobody', () => {
  assert.deepEqual([[...peopleNamed(makePlan({ items: [makeWork()] }))], [...peopleNamed(makePlan())]], [['dana'], []]);
});
