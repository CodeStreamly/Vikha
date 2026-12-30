// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a route or a tool needs, met by any one of its rights, and who says what a project is called. */
import assert from 'node:assert/strict';
import type { ProjectsSeen, Role, RoleAct, RoleKind } from '@vikha/domain';
import { test } from 'vitest';
import {
  isMet,
  LackingRightError,
  MONEY_SEEN,
  OF_COSTS,
  OF_PAYMENTS,
  OF_PEOPLE,
  OF_SETTINGS,
  OF_TASKS,
  PROJECT_NAMED,
  ROLES_SAVED,
  type Need,
} from '../../src/domain/needs.ts';
import { mayName, mayNameAny, NamingRefusedError } from '../../src/domain/naming.ts';
import type { Rights } from '../../src/domain/rights.ts';
import { EVERYTHING, only, type Tick } from '../oneRight.ts';
import { rightsBy } from '../rights.ts';

/** The site and the app, with nobody on them. */
const GROUND = { projects: ['site', 'app'].map((id) => ({ id, team: [] })), people: [{ id: 'dana' }] };

/** The rights of one the plan does not name, by a role of this one tick, on these projects. */
function having(kind: RoleKind, act: RoleAct, projects: ProjectsSeen = 'all', person?: string): Rights {
  const role: Role = {
    id: 'R-1',
    name: 'Own',
    can: { [kind]: { do: ['see', act], whose: kind === 'plan' ? 'projects' : 'all' } },
  };
  return rightsBy(role, GROUND, { projects, ...(person === undefined ? {} : { person }) });
}

/** Each need, the acts any one of which meets it, and what one who lacks it is told they may not do. */
const NEEDS: readonly (readonly [Need, readonly Tick[], string])[] = [
  [MONEY_SEEN, ['payments.see', 'costs.see', 'contracts.see'], 'view the money'],
  [OF_PAYMENTS.seen, ['payments.see'], 'view the money'],
  [OF_PAYMENTS.added, ['payments.create'], 'edit the money'],
  [OF_PAYMENTS.changed, ['payments.change'], 'edit the money'],
  [OF_PAYMENTS.deleted, ['payments.delete'], 'edit the money'],
  [OF_PAYMENTS.saved, ['payments.create', 'payments.change', 'payments.delete'], 'edit the money'],
  [OF_COSTS.seen, ['costs.see'], 'view the money'],
  [OF_COSTS.added, ['costs.create'], 'edit the money'],
  [OF_COSTS.changed, ['costs.change'], 'edit the money'],
  [OF_COSTS.deleted, ['costs.delete'], 'edit the money'],
  [OF_COSTS.saved, ['costs.create', 'costs.change', 'costs.delete'], 'edit the money'],
  [OF_TASKS.added, ['plan.change', 'tasks.create'], 'edit the tasks'],
  [OF_TASKS.changed, ['plan.change', 'tasks.change'], 'edit the tasks'],
  [PROJECT_NAMED, ['plan.change', 'settings.change'], 'edit the chart'],
  [OF_PEOPLE.seen, ['people.see'], 'view the people'],
  [OF_PEOPLE.listed, ['people.see', 'settings.see', 'roles.see'], 'view the people'],
  [OF_PEOPLE.added, ['people.create'], 'edit the people'],
  [OF_PEOPLE.changed, ['people.change'], 'edit the people'],
  [OF_PEOPLE.carded, ['contracts.change', 'people.change'], 'edit the people'],
  [OF_PEOPLE.agreed, ['contracts.change'], 'edit the contracts'],
  [OF_PEOPLE.roles, ['roles.change'], 'edit the people'],
  [ROLES_SAVED, ['roles.create', 'roles.change', 'roles.delete'], 'edit the roles'],
  [OF_SETTINGS.seen, ['settings.see'], 'view the settings'],
  [OF_SETTINGS.changed, ['settings.change'], 'edit the settings'],
];

/** The acts each of which, alone in a role, meets the need. */
function metBy(need: Need): Tick[] {
  return EVERYTHING.filter((tick) => isMet(rightsBy(only(tick), GROUND), need));
}

test('each need is met by any one of its rights and by no other act of any kind, and says what is lacking', () => {
  assert.deepEqual(
    NEEDS.map(([need]) => [metBy(need), need.told]),
    NEEDS.map(([, acts, told]) => [acts, told]),
  );
});

test('one’s own card is no right to everybody’s, and one’s own tasks are a right to ask for a change of a task', () => {
  const rights = having('meetings', 'see', 'all', 'dana');
  assert.deepEqual(
    [rights.mayFor('people', 'see', 'dana'), isMet(rights, OF_PEOPLE.seen), isMet(rights, OF_TASKS.changed)],
    [true, false, true],
  );
});

test('a refusal says what may not be done, and keeps the words for the page', () => {
  const refusal = new LackingRightError(OF_TASKS.added);
  assert.deepEqual(
    [refusal.message, refusal.does, refusal.name],
    ['You may not edit the tasks of this workspace', 'edit the tasks', 'LackingRightError'],
  );
});

test('a project is called anew by one who changes its plan, or the settings and sees it', () => {
  const [plan, settings] = [having('plan', 'change', ['site']), having('settings', 'change', ['site'])];
  const asked = (rights: Rights): boolean[] => ['site', 'app', null].map((project) => mayName(rights, project));
  assert.deepEqual(
    [asked(plan), asked(settings), asked(having('plan', 'change')), asked(having('tasks', 'change'))],
    [
      [true, false, false],
      [true, false, false],
      [true, true, true],
      [false, false, false],
    ],
  );
  assert.deepEqual(
    [plan, settings, having('tasks', 'change')].map((rights) => mayNameAny(rights)),
    [true, true, false],
  );
});

test('a name refused with no reason of its own says it is the names of projects', () => {
  assert.deepEqual(
    [new NamingRefusedError().message, new NamingRefusedError('Not this one').message],
    ['You may not change what the projects are called', 'Not this one'],
  );
});

test('a role that reaches one’s own records lets one change one’s own card, and opens no list and no invitation', () => {
  const can = { people: { do: ['see', 'create', 'change'], whose: 'own' } } as const;
  const rights = rightsBy({ id: 'R-1', name: 'Own', can }, GROUND, { person: 'dana' });
  const needs = [OF_PEOPLE.changed, OF_PEOPLE.carded, OF_PEOPLE.seen, OF_PEOPLE.listed, OF_PEOPLE.added];
  assert.deepEqual(
    needs.map((need) => isMet(rights, need)),
    [true, true, false, false, false],
  );
});
