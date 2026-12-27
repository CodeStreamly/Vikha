// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What is kept of a person's access as the design system's own forms say it: exactly that, or a refusal. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessKept } from '../../../src/application/rolesKept.ts';
import type { MemberRole, WorkspaceMember } from '../../../../design-system/index.d.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { asTold } from '../../inviting.ts';

const { GanttRoles, GanttClient } = await openDesignSystem();

/** Dana as she is kept: a member of the pier's project alone; `over` changes some of it. */
function makeDana(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return {
    person: 'dev-1',
    role: 'member',
    access: { projects: ['pier'] },
    state: 'active',
    ...over,
  };
}

/** What is kept once the form gives these roles to a member, their exceptions left as they are. */
function keptWith(before: WorkspaceMember, roles: MemberRole[]) {
  const stood = GanttRoles.kept(before)?.except ?? [];
  return accessKept(GanttRoles.edit.give(before, roles, stood), before, GanttRoles);
}

void test('a person given a second project sees those two and no other', () => {
  const kept = keptWith(makeDana(), [{ role: 'member', projects: ['pier', 'harbor'] }]);
  assert.deepEqual(kept, {
    role: 'member',
    access: { projects: ['pier', 'harbor'] },
  });
});

void test('a person of every project narrowed to one sees that one', () => {
  const kept = keptWith(makeDana({ access: {} }), [{ role: 'member', projects: ['pier'] }]);
  assert.deepEqual(kept, { role: 'member', access: { projects: ['pier'] } });
});

void test('a member made a manager or finance goes no further where their exceptions stay than those say', () => {
  const kept = ['manager', 'finance'].map((role) => keptWith(makeDana(), [{ role, projects: 'all' }]));
  assert.deepEqual(kept, [
    { role: 'manager', access: { areas: { load: 'view', timeOff: 'view', people: 'view' }, projects: 'all' } },
    { role: 'finance', access: { areas: {}, projects: 'all' } },
  ]);
});

void test('a manager made a member keeps the areas set by hand that the form still shows, and no right of a manager', () => {
  const before = makeDana({ role: 'manager', access: { areas: { money: 'none', settings: 'edit', log: 'view' } } });
  const kept = keptWith(before, [{ role: 'member', projects: ['pier'] }]);
  assert.deepEqual(kept, {
    role: 'member',
    access: { areas: { money: 'none', settings: 'edit' }, projects: ['pier'] },
  });
});

void test('a role chosen with its exceptions taken away is that role whole', () => {
  const kept = accessKept(
    GanttRoles.edit.give(makeDana(), [{ role: 'manager', projects: 'all' }], []),
    makeDana(),
    GanttRoles,
  );
  assert.deepEqual(kept, { role: 'manager', access: { projects: 'all' } });
});

void test('an area closed by hand stays closed when the projects change, and opens when its exception is taken away', () => {
  const before = makeDana({
    role: 'manager',
    access: { areas: { money: 'none' }, projects: ['pier'] },
  });
  const roles: MemberRole[] = [{ role: 'manager', projects: 'all' }];
  const opened = accessKept(GanttRoles.edit.give(before, roles, []), before, GanttRoles);
  assert.deepEqual(
    [keptWith(before, roles), opened],
    [
      {
        role: 'manager',
        access: { areas: { money: 'none' }, projects: 'all' },
      },
      { role: 'manager', access: { projects: 'all' } },
    ],
  );
});

void test('no role, two roles, a role the server does not keep and a client’s openings are refused', () => {
  const [member, sponsor] = [
    { role: 'member', projects: ['pier'] },
    { role: 'sponsor', projects: ['pier'] },
  ];
  const given = [[], [member, sponsor], [sponsor]].map((roles) => GanttRoles.edit.give(makeDana(), roles, []));
  const client = GanttClient.open(makeDana(), GanttClient.chosen({}, ['pier']));
  const told = [...given, client].map((one) => {
    try {
      return accessKept(one, makeDana(), GanttRoles);
    } catch (error: unknown) {
      return String(error);
    }
  });
  const refused =
    'NotKeptError: Vikha keeps one role for a person yet: manager, member or finance; nothing was changed';
  assert.deepEqual(told, [refused, refused, refused, refused]);
});

void test('an exception added is refused, for a person kept and for one not there yet', () => {
  const except = [
    {
      projects: ['pier'],
      can: { tasks: { do: [], whose: 'projects' as const } },
    },
  ];
  const given = GanttRoles.edit.give(makeDana(), [{ role: 'member', projects: ['pier'] }], except);
  const refused = {
    name: 'NotKeptError',
    message: 'Vikha does not keep an exception to a role yet; nothing was changed',
  };
  assert.throws(() => accessKept(given, makeDana(), GanttRoles), refused);
  assert.throws(() => accessKept(given, makeDana(), asTold), refused);
  assert.throws(() => accessKept(given, makeDana(), { ...asTold, kept: () => null }), refused);
  assert.throws(() => accessKept(given, null, GanttRoles), refused);
  assert.throws(() => accessKept(given, null, { ...asTold, kept: () => ({ ...makeDana(), except }) }), refused);
});

void test('a role told with no exceptions is kept with its projects alone', () => {
  const kept = accessKept({ role: 'member', roles: [{ role: 'manager', projects: ['pier'] }] }, makeDana(), GanttRoles);
  assert.deepEqual(kept, { role: 'manager', access: { projects: ['pier'] } });
});

void test('a member told by no roles, removed or brought back, is kept as they come', () => {
  const kept = [makeDana(), { role: 'member' as const }].map((one) => accessKept(one, null, GanttRoles));
  assert.deepEqual(kept, [
    { role: 'member', access: { projects: ['pier'] } },
    { role: 'member', access: {} },
  ]);
});
