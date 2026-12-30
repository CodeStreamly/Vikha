// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A role is its ticks: what a row of it opens, what the ready roles come with, what the workspace changed of them, and
 * whose a role about to be saved is, a client's or a team's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ROLE_KINDS, type RoleKind } from '../src/roleKinds.ts';
import {
  readyRole,
  roleBy,
  roleDiff,
  roleMark,
  roleOpens,
  roleRow,
  roleSettled,
  rolesOf,
  type RoleOpens,
  type RoleRow,
} from '../src/roles.ts';
import { makeRole, rowOf } from './roleSpaces.ts';

/** The role's row of the kind of this name. */
function rowIn(role: RoleOpens, kind: RoleKind): RoleRow | undefined {
  return ROLE_KINDS.filter(({ id }) => id === kind).map((row) => roleRow(role, row))[0];
}

/** The kinds a role opens, each with its acts and its reach. */
function opened(role: RoleOpens): string[] {
  const rows = ROLE_KINDS.map((kind) => ({ id: kind.id, ...roleRow(role, kind) }));
  return rows.filter((row) => row.do.length > 0).map((row) => `${row.id} ${row.do.join(' ')} @${row.whose}`);
}

test('a client’s role opens what waits for their answer and the reports, on its projects', () => {
  assert.deepEqual(opened(readyRole('client')), [
    'charters see decide @projects',
    'requests see decide @projects',
    'acceptance see decide @projects',
    'reports see @projects',
  ]);
});

test('a resource manager reaches the people of their own teams', () => {
  assert.deepEqual(opened(readyRole('resources')), [
    'charters see @projects',
    'plan see @projects',
    'team see create change delete @projects',
    'people see create change delete @people',
    'load see @people',
    'timeOff see create change delete decide @people',
  ]);
});

test('money and contracts are open to the ready roles that answer for them', () => {
  assert.deepEqual(
    [readyRole('finance'), readyRole('manager'), readyRole('sponsor'), readyRole('member')].map((role) =>
      opened(role).filter((row) => /^(payments|costs|contracts) /.test(row)),
    ),
    [
      [
        'payments see create change delete decide @projects',
        'costs see create change delete @projects',
        'contracts see create change delete @all',
      ],
      ['payments see create change @projects', 'costs see create change @projects'],
      ['payments see @projects', 'costs see @projects'],
      [],
    ],
  );
});

test('the people of a project are seen by those who run it, its team and its finance, not by an observer', () => {
  const ids = ['manager', 'member', 'finance', 'observer'] as const;
  assert.deepEqual(
    ids.map((id) => opened(readyRole(id)).filter((row) => row.startsWith('people '))),
    [['people see @projects'], ['people see @projects'], ['people see @projects'], []],
  );
});

test('the settings are the whole workspace’s, and the clients are kept with the people', () => {
  const rows = ROLE_KINDS.filter(({ id }) => id === 'settings' || id === 'clients');
  assert.deepEqual(
    rows.map(({ id, area, whose }) => [id, area, whose]),
    [
      ['clients', 'people', ['all', 'projects']],
      ['settings', 'settings', ['all']],
    ],
  );
});

test('a ready role has no name of its own, and only the client’s has the mark', () => {
  const roles = [readyRole('client'), readyRole('observer')].map(({ id, name, client }) => [id, name, client]);
  assert.deepEqual(roles, [
    ['client', null, true],
    ['observer', null, undefined],
  ]);
});

test('a kind the role does not hold is closed, at the reach the kind usually has', () => {
  assert.deepEqual(
    [rowIn(makeRole(), 'payments'), rowIn(makeRole(), 'settings')],
    [
      { do: [], whose: 'projects' },
      { do: [], whose: 'all' },
    ],
  );
});

test('a reach the kind does not have is the widest of its own that is no wider, and with none such the row is closed', () => {
  const role = makeRole({ can: { ...rowOf('tasks', ['see'], 'people'), ...rowOf('payments', ['see'], 'people') } });
  assert.deepEqual(
    [rowIn(role, 'tasks'), rowIn(role, 'payments')],
    [
      { do: ['see'], whose: 'own' },
      { do: [], whose: 'projects' },
    ],
  );
});

test('an act the kind does not have is not in its row, and the acts are read in the order of the table', () => {
  const role = makeRole({ can: rowOf('reports', ['decide', 'change', 'see']) });
  assert.deepEqual(rowIn(role, 'reports'), { do: ['see', 'change'], whose: 'projects' });
});

test('a role with a client’s mark holds only what can be opened to a client, on its projects', () => {
  const rows = { ...rowOf('charters', ['see', 'change', 'decide'], 'all'), ...rowOf('tasks', ['see']) };
  assert.deepEqual(opened(makeRole({ can: rows, client: true })), ['charters see decide @projects']);
});

test('the workspace’s roles are the ready ones, as it changed them, then its own', () => {
  const kept = [makeRole(), makeRole({ id: 'manager', name: null, can: rowOf('risks', ['see']) })];
  const roles = rolesOf(kept);
  assert.deepEqual(
    [roles.map(({ id }) => id), roles.slice(0, 1).flatMap(opened)],
    [
      ['manager', 'sponsor', 'client', 'product', 'member', 'resources', 'office', 'observer', 'finance', 'R-1'],
      ['risks see @projects'],
    ],
  );
});

test('a role is found by its id: a ready one as it came or as changed, one of the workspace’s own, or none', () => {
  const kept = [makeRole(), makeRole({ id: 'observer', name: null, can: rowOf('log', ['see'], 'all') })];
  assert.deepEqual(
    [roleBy(kept, 'R-1'), roleBy(kept, 'observer')?.can, roleBy(kept, 'client')?.client, roleBy(kept, 'R-gone')],
    [makeRole(), rowOf('log', ['see'], 'all'), true, null],
  );
});

test('what opens by an id is the rows and the mark: a changed ready role keeps the mark it comes with', () => {
  const kept = [makeRole({ id: 'client', can: rowOf('reports', ['see']) }), makeRole({ id: 'member', client: true })];
  assert.deepEqual(
    [roleOpens(kept, 'client'), roleOpens(kept, 'member')?.client, roleOpens([], 'client')?.client],
    [{ can: rowOf('reports', ['see']), client: true }, undefined, true],
  );
  assert.deepEqual([roleOpens([makeRole()], 'R-1'), roleOpens(kept, 'R-1')], [makeRole(), null]);
});

test('the mark of a role about to be saved is the workspace’s: of its id, else of what it is copied from', () => {
  const kept = [makeRole({ id: 'R-guest', client: true }), makeRole()];
  const marks = [
    { id: 'client' },
    { id: 'manager', from: 'client' },
    { id: 'R-guest', from: 'manager' },
    { id: 'R-1', from: 'client' },
    { id: 'R-2', from: 'R-guest' },
    { id: 'R-2', from: 'observer' },
    { id: 'R-2', from: 'R-gone' },
    { id: 'R-2' },
  ].map((draft) => roleMark(kept, draft));
  assert.deepEqual(marks, [true, false, true, false, true, false, null, null]);
});

test('a draft is settled by the workspace’s mark: it neither gains a client’s mark nor loses it, and keeps its name', () => {
  const rows = { ...rowOf('tasks', ['see'], 'people'), ...rowOf('reports', ['see', 'change'], 'all') };
  const copied = roleSettled([], makeRole({ from: 'client', can: rows }));
  const claimed = roleSettled([], makeRole({ from: 'member', can: rows, client: true }));
  assert.deepEqual(copied, makeRole({ from: 'client', can: rowOf('reports', ['see']), client: true }));
  assert.deepEqual(
    claimed,
    makeRole({
      from: 'member',
      can: { ...rowOf('tasks', ['see'], 'own'), ...rowOf('reports', ['see', 'change'], 'all') },
    }),
  );
});

test('a change of a role is said act by act, with a reach where the row stays open, and the mark last', () => {
  const was = makeRole({ can: { ...rowOf('tasks', ['see', 'delete']), ...rowOf('load', ['see']) } });
  const can = { ...rowOf('tasks', ['see']), ...rowOf('contracts', ['see'], 'all'), ...rowOf('load', ['see'], 'all') };
  assert.deepEqual(roleDiff(was, { can, client: true }), [
    { kind: 'tasks', act: 'delete', on: false },
    { kind: 'contracts', act: 'see', on: true },
    { kind: 'load', whose: 'all' },
    { client: true },
  ]);
});

test('a role that is closed in a kind changes no reach there, and one that is the same changes nothing', () => {
  const was = makeRole({ can: rowOf('load', ['see'], 'all') });
  assert.deepEqual([roleDiff(was, makeRole()), roleDiff(was, was)], [[{ kind: 'load', act: 'see', on: false }], []]);
});

test('a client’s role that becomes a team’s says so, its rows still read as a client’s', () => {
  const was = makeRole({ client: true });
  assert.deepEqual(roleDiff(was, { can: { ...rowOf('tasks', ['see']), ...rowOf('reports', ['see']) } }), [
    { kind: 'reports', act: 'see', on: true },
    { client: false },
  ]);
});
