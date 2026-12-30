// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a route or a tool needs, met by any one of its rights, and who says what a project is called. */
import assert from 'node:assert/strict';
import type { ProjectsSeen, Role, RoleAct, RoleKind } from '@vikha/domain';
import { test } from 'vitest';
import { isMet, LackingRightError, MONEY_SEEN, OF_PEOPLE, OF_TASKS, type Need } from '../../src/domain/needs.ts';
import { mayName, mayNameAny, NamingRefusedError } from '../../src/domain/naming.ts';
import type { Rights } from '../../src/domain/rights.ts';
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

test.each([
  ['the money', MONEY_SEEN, [having('payments', 'see'), having('costs', 'see'), having('contracts', 'see')]],
  ['a task’s change', OF_TASKS.changed, [having('tasks', 'change'), having('plan', 'change')]],
  ['people', OF_PEOPLE.seen, [having('people', 'see')]],
] as const)('%s is met by any one of its rights, and by no other', (_what, need: Need, held) => {
  assert.deepEqual(
    [held.map((one) => isMet(one, need)), isMet(having('meetings', 'see'), need)],
    [held.map(() => true), ...[false]],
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
