// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * People's rights drawn at random, for the tests that hold the access rules for every person, role and set of opened
 * projects.
 *
 * @remarks
 * The owner is not drawn: a workspace's settings name them, no kept row does. The history is never drawn above
 * «view»: nobody holds more of it, the owner included, so nobody can be given it.
 */
import { fc } from '@fast-check/vitest';
import { workspaceMember, type AccessLevel, type WorkspaceMember } from '@vikha/domain';
import { makeEmail } from './factories.ts';
import type { Access } from './setAreas.ts';

/** The projects of every drawn workspace. */
export const PROJECTS = ['site', 'app', 'crm'] as const;

/** Any level. */
const level = fc.constantFrom<AccessLevel>('none', 'view', 'edit');

/** An arbitrary level of each area. */
const levels = {
  ...{ tasks: level, meetings: level, chart: level, load: level, timeOff: level },
  ...{ money: level, people: level, settings: level, log: fc.constantFrom<AccessLevel>('none', 'view') },
};

/** Some of the projects, none and each of them among the cases. */
export const someProjects = fc.subarray([...PROJECTS]);

/** Which projects are opened: every one, or some. */
const opened = fc.oneof(fc.constant('all' as const), someProjects);

/** A level of every area. */
export const areaLevels: fc.Arbitrary<Access['areas']> = fc.record(levels);

/** A role anyone but the owner has. */
const roles = fc.constantFrom('manager', 'member', 'finance', 'client');

/**
 * Rights changed by hand over a role: none, some or all of the areas, and the projects or not; the settings alone
 * among the cases, which give a manager as much as the owner has.
 */
const byHand = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ areas: fc.record(levels, { requiredKeys: [] }), projects: opened }, { requiredKeys: [] }),
  },
  { weight: 1, arbitrary: fc.constant({ areas: { settings: 'edit' as const } }) },
);

/** Whether they are in the workspace: more often in than not. */
const states = fc.constantFrom('active', 'active', 'active', 'invited', 'left');

/** The person of this name, by their email at Acme, with any role, rights by hand and state. */
export function drawnMember(name: string): fc.Arbitrary<WorkspaceMember> {
  return fc
    .record({ role: roles, access: byHand, state: states })
    .map((drawn) => workspaceMember({ email: makeEmail(name), person: name, ...drawn }));
}
