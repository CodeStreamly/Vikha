// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Workspaces with their members kept by one role each, and changes of their roles, drawn at random.
 *
 * @remarks
 * Omar makes the change: the owner is drawn nowhere, and Nadia is it. He mostly has a role with nearly every act, so
 * that enough of the changes are let through. No role reaches the people of one's teams, which no workspace keeps.
 */
import { fc } from '@fast-check/vitest';
import {
  ROLE_KINDS,
  ROLES_READY,
  roleBy,
  roleSettled,
  rolesKept,
  type Role,
  type RoleRows,
  type WorkspaceMember,
} from '@vikha/domain';
import type { RoleAsked } from '../src/domain/changingRoles.ts';
import type { Judging } from '../src/domain/seatChanges.ts';
import { drafts, givers, roleMembers, rows } from './drawnRoles.ts';
import { makeEmail, makeMember } from './factories.ts';

/** Everybody of a drawn workspace but its owner; Omar, the first, makes the change. */
const NAMES = ['omar', 'dana', 'lee'] as const;

/** The rows without those that reach the people of one's teams. */
function withoutTeams(can: RoleRows): RoleRows {
  return Object.fromEntries(Object.entries(can).filter(([, { whose }]) => whose !== 'people'));
}

/** The seat of this person with what the drawn member was given, kept by one role as the workspace keeps it. */
function seatOf(roles: readonly Role[], name: string, drawn: Parameters<typeof rolesKept>[1]): WorkspaceMember {
  const seat = { email: makeEmail(name), person: name, state: drawn.state };
  const { roles: given, except } = rolesKept(roles, drawn);
  const [{ role, projects }] = [given[0] ?? { role: 'member', projects: [] }];
  const apart = except.map((one) => ({ ...one, can: withoutTeams(one.can) }));
  if (!('roles' in drawn) && drawn.role !== 'owner') return { ...seat, role, access: drawn.access };
  return { ...seat, role, access: { projects, except: apart } };
}

/** A workspace, its roles as they are kept, and its people. */
export const judgings: fc.Arbitrary<Judging> = fc
  .record({ drawn: givers, others: fc.tuple(roleMembers, roleMembers) })
  .map(({ drawn: { space, giver }, others }) => {
    const roles = space.roles.map((role) => roleSettled(space.roles, { ...role, can: withoutTeams(role.can) }));
    const kept = [{ ...giver, state: 'active' as const }, ...others].map((one, at) =>
      seatOf(roles, NAMES[at] ?? '', one),
    );
    const members = NAMES.map((id) => makeMember({ id, email: makeEmail(id) }));
    const team = { timezone: 'UTC', members };
    return {
      roster: { owner: makeEmail('nadia'), team, kept },
      space: { ...space, roles, teams: undefined, people: [...NAMES] },
      hasComeIn: false,
    };
  });

/** What is drawn of a change, before it is laid over a workspace. */
const DRAWN = fc.record({
  action: fc.constantFrom('role.add', 'role.edit', 'role.edit', 'role.back', 'role.remove', 'role.remove'),
  draft: drafts,
  own: fc.constantFrom('R-1', 'R-2', 'R-guest'),
  to: fc.constantFrom('member', 'client', 'finance', 'R-1', 'R-2'),
  over: rows(3),
  isReachOnly: fc.boolean(),
});

/** The rows as they are kept, a kind that is not kept closed, each reaching as the one drawn. */
function reachesOf(drawn: RoleRows, kept: RoleRows): RoleRows {
  const kinds = ROLE_KINDS.flatMap(({ id }) => (drawn[id] ? [[id, { ...drawn[id], do: kept[id]?.do ?? [] }]] : []));
  return Object.fromEntries(kinds) as RoleRows;
}

/** The change drawn over this workspace, its form opened over the role as it is. */
function askedIn(
  { space: { roles } }: Judging,
  drawn: typeof DRAWN extends fc.Arbitrary<infer D> ? D : never,
): RoleAsked {
  const { action, draft, own, to, over, isReachOnly } = drawn;
  const id = action === 'role.remove' ? own : draft.id;
  const seen = roleBy(roles, id) ?? { name: null, can: {} };
  const moved = isReachOnly ? reachesOf(over, seen.can) : over;
  if (action === 'role.add') return { action, from: to, name: 'Drawn', can: withoutTeams(draft.can) };
  if (action === 'role.edit') return { action, id, seen, name: 'Drawn', can: withoutTeams({ ...seen.can, ...moved }) };
  return action === 'role.back'
    ? { action, id: isReady(id) ? id : 'member', seen: seenOf(roles, id) }
    : { action, id, seen, to };
}

/** Whether the role comes with Vikha. */
const isReady = (id: string): boolean => ROLES_READY.some((ready) => ready === id);

/** The ready role a return is opened over. */
function seenOf(roles: readonly Role[], id: string): Role | { name: null; can: RoleRows } {
  return roleBy(roles, isReady(id) ? id : 'member') ?? { name: null, can: {} };
}

/** A workspace and a change of its roles. */
export const roleChanges: fc.Arbitrary<{ judging: Judging; asked: RoleAsked }> = fc
  .record({ judging: judgings, drawn: DRAWN })
  .map(({ judging, drawn }) => ({ judging, asked: askedIn(judging, drawn) }));
