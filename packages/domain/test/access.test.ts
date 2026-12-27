// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Rights inside a workspace: a role is a template of areas, a person's rights changed by hand win over it, the owner
 * may do everything but change the log, a person not in (invited, left, unknown) may do nothing, and a person limited
 * to some projects sees only those.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  ACCESS_AREAS,
  accessGiven,
  accessOf,
  canDo,
  mayAddProjects,
  mayNameProjects,
  reachesNoFurther,
  seesProject,
  workspaceMember,
  type AccessArea,
  type AccessRole,
  type WorkspaceMember,
} from '../src/access.ts';

/** A member of this role, these changes by hand and this state, by an invented address. */
function makeMember(
  role: AccessRole,
  access: WorkspaceMember['access'] = {},
  state: WorkspaceMember['state'] = 'active',
): WorkspaceMember {
  return workspaceMember({ email: 'dana@acme.example', person: 'dana', role, access, state });
}

/** What the member may do in each area, in the areas' order: edit, view or none. */
function reachOf(member: WorkspaceMember | null): string[] {
  const reach = (area: AccessArea): string => {
    if (canDo(member, area, 'edit')) return 'edit';
    return canDo(member, area) ? 'view' : 'none';
  };
  return ACCESS_AREAS.map(reach);
}

test('the areas are listed in the order the design system lists them', () => {
  assert.deepEqual(ACCESS_AREAS, [
    'tasks',
    'meetings',
    'chart',
    'load',
    'timeOff',
    'money',
    'people',
    'settings',
    'log',
  ]);
});

test('each role gives the areas of its template, as the design system draws them', () => {
  assert.deepEqual(
    [makeMember('owner'), makeMember('manager'), makeMember('member'), makeMember('finance'), makeMember('client')].map(
      reachOf,
    ),
    [
      ['edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'view'],
      ['edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'edit', 'view', 'view'],
      ['edit', 'edit', 'view', 'view', 'view', 'none', 'view', 'none', 'none'],
      ['view', 'none', 'view', 'view', 'view', 'edit', 'view', 'none', 'none'],
      ['view', 'none', 'view', 'none', 'none', 'none', 'none', 'none', 'none'],
    ],
  );
});

test('rights changed by hand win over the role, area by area, and the projects too', () => {
  const changed = accessOf(makeMember('member', { areas: { money: 'view', meetings: 'none' }, projects: ['site'] }));
  assert.deepEqual(
    [changed.areas.money, changed.areas.meetings, changed.areas.tasks, changed.projects],
    ['view', 'none', 'edit', ['site']],
  );
});

test("the owner's rights are the owner's template whatever was changed by hand", () => {
  const owner = accessOf(makeMember('owner', { areas: { money: 'none' }, projects: [] }));
  assert.deepEqual([owner.areas.money, owner.projects], ['edit', 'all']);
});

test('nobody, an invited person and one who left may do nothing, not even the owner they were', () => {
  const left = makeMember('owner', {}, 'left');
  const invited = makeMember('manager', {}, 'invited');
  assert.deepEqual(
    [reachOf(null), reachOf(left), reachOf(invited)].map((reach) => reach.filter((level) => level !== 'none')),
    [[], [], []],
  );
  assert.deepEqual(
    [seesProject(null, 'site'), seesProject(left, 'site'), seesProject(invited, 'site')],
    [false, false, false],
  );
});

test('a person limited to some projects sees only those; a client sees none, also one they were given', () => {
  const limited = makeMember('member', { projects: ['site', 'app'] });
  assert.deepEqual(
    [seesProject(limited, 'site'), seesProject(limited, 'crm'), seesProject(makeMember('member'), 'crm')],
    [true, false, true],
  );
  assert.deepEqual(
    [seesProject(makeMember('client'), 'site'), seesProject(makeMember('client', { projects: ['site'] }), 'site')],
    [false, false],
  );
});

test('a client keeps an area opened to them by hand', () => {
  const { areas } = accessOf(makeMember('client', { areas: { timeOff: 'view' } }));
  assert.deepEqual([areas.timeOff, areas.tasks, areas.money], ['view', 'view', 'none']);
});

test('a client reaches no project of those they were given, by hand or all of them, and what they were given is told', () => {
  const given = [makeMember('client', { projects: ['site'] }), makeMember('client', { projects: 'all' })];
  assert.deepEqual(
    [given.map((member) => accessOf(member).projects), given.map((member) => accessGiven(member).projects)],
    [
      [[], []],
      [['site'], 'all'],
    ],
  );
});

test('the projects are named by one who may edit the chart or the settings: the owner and a manager by their templates', () => {
  const roles = ['owner', 'manager', 'member', 'finance', 'client'] as const;
  assert.deepEqual(
    roles.filter((role) => mayNameProjects(accessOf(makeMember(role)))),
    ['owner', 'manager'],
  );
  const byHand = [{ settings: 'edit' }, { chart: 'edit' }, { settings: 'view', chart: 'view' }] as const;
  assert.deepEqual(
    byHand.map((areas) => mayNameProjects(accessOf(makeMember('member', { areas })))),
    [true, true, false],
  );
});

test('a project is made in Vikha by the owner and a manager who is in, whatever else a person may edit', () => {
  const roles = ['owner', 'manager', 'member', 'finance', 'client'] as const;
  const areas = { chart: 'edit', settings: 'edit' } as const;
  assert.deepEqual(
    roles.filter((role) => mayAddProjects(makeMember(role, { areas }))),
    ['owner', 'manager'],
  );
  const out = [null, makeMember('owner', {}, 'left'), makeMember('manager', {}, 'invited')];
  assert.deepEqual(out.map(mayAddProjects), [false, false, false]);
});

test('a member is in, with nothing changed by hand, unless told otherwise', () => {
  const kept = workspaceMember({ email: makeMember('finance').email, person: 'nadia', role: 'finance' });
  assert.deepEqual([kept.access, kept.state], [{}, 'active']);
});

test('access reaches no further than another when no area goes higher and no project is outside it', () => {
  const managerAccess = accessOf(makeMember('manager'));
  const cases: [WorkspaceMember, boolean][] = [
    [makeMember('member'), true],
    [makeMember('manager'), true],
    [makeMember('owner'), false],
    [makeMember('member', { areas: { settings: 'edit' } }), false],
    [makeMember('client', { projects: ['acme'] }), true],
  ];
  assert.deepEqual(
    cases.map(([member]) => reachesNoFurther(accessOf(member), managerAccess)),
    cases.map(([, expected]) => expected),
  );
});

test('a person limited to some projects reaches no project outside them, nor all of them', () => {
  const limited = accessOf(makeMember('member', { projects: ['acme', 'lumen'] }));
  assert.deepEqual(
    [
      reachesNoFurther(accessOf(makeMember('member', { projects: ['lumen'] })), limited),
      reachesNoFurther(accessOf(makeMember('member', { projects: ['acme', 'orbit'] })), limited),
      reachesNoFurther(accessOf(makeMember('member')), limited),
    ],
    [true, false, false],
  );
});
