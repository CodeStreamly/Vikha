// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Workspaces with roles drawn at random, and members kept either way, for the tests that hold the shared domain's rules
 * of roles to the design system's.
 *
 * @remarks
 * Rows are drawn wider than a form lets a person tick them (a reach the kind does not have, an act without seeing),
 * and records name what is not there (a role that is gone, a project that is not in the list), since the rules are
 * asked about these too.
 */
import { fc } from '@fast-check/vitest';
import {
  ROLE_KINDS,
  ROLES_READY,
  readyRole,
  type Role,
  type RoleException,
  type RoleGiven,
  type RoleMember,
  type RoleRows,
  type RoleSpace,
  type RoleWhose,
} from '@vikha/domain';
import { areaLevels } from './drawnAccess.ts';
import { makeEmail } from './factories.ts';

/** The projects a drawn workspace may have. */
const LISTED = ['site', 'app', 'crm', 'shop'] as const;

/** Every project a drawn record names: `lost` is in no workspace's list. */
const NAMED = [...LISTED, 'lost'] as const;

/** The people of every drawn workspace. */
const TEAM = ['dana', 'nadia', 'omar', 'lee'] as const;

/** The roles that records name most, so that a role which moves is one that somebody has. */
const OFTEN = ['member', 'client', 'R-1', 'R-2', 'R-guest'] as const;

/** Every id a record may name a role by; `R-gone` is a role that no workspace has. */
const roleIds = fc.constantFrom(...ROLES_READY, ...OFTEN, ...OFTEN, 'R-gone');

/** Any reach, whatever the kind offers. */
const reaches = fc.constantFrom<RoleWhose>('all', 'projects', 'people', 'own');

/** Rows of some of the kinds, at most this many. */
export function rows(most: number): fc.Arbitrary<RoleRows> {
  const row = fc
    .constantFrom(...ROLE_KINDS)
    .chain(({ id, acts }) => fc.tuple(fc.constant(id), fc.record({ do: fc.subarray([...acts]), whose: reaches })));
  return fc.array(row, { maxLength: most }).map((drawn) => Object.fromEntries(drawn));
}

/** What a role opens: a ready one's rows with some of them drawn anew, or rows of its own. */
const opened = fc.oneof(
  fc.tuple(fc.constantFrom(...ROLES_READY), rows(4)).map(([id, over]): RoleRows => ({ ...readyRole(id).can, ...over })),
  rows(10),
);

/** Whether a role says of itself that it is a client's. */
const marks = fc.constantFrom<Pick<Role, 'client'>>({}, {}, { client: true });

/** A role kept under this id, or a draft of it. */
function roleOf(id: string): fc.Arbitrary<Role> {
  const name = ROLES_READY.some((ready) => ready === id) ? null : `Role ${id}`;
  return fc
    .record({ can: opened, mark: marks, from: fc.option(roleIds, { nil: undefined }) })
    .map(({ can, mark, from }) => ({ id, name, can, from, ...mark }));
}

/** A role about to be saved: one of the workspace's, or one of a new id. */
export const drafts: fc.Arbitrary<Role> = fc.oneof(roleIds, fc.constant('R-drafted')).chain(roleOf);

/** A client's role with rows of every kind, those that can be opened to a client among them. */
const guests: fc.Arbitrary<Role> = roleOf('R-guest').map((role) => ({ ...role, from: 'client', client: true }));

/** The roles a workspace keeps: some ready ones changed, and some of its own. */
const keptRoles: fc.Arbitrary<Role[]> = fc
  .tuple(
    fc.subarray([...ROLES_READY], { maxLength: 3 }).chain((ids) => fc.tuple(...ids.map(roleOf))),
    fc.option(roleOf('R-1'), { nil: undefined, freq: 4 }),
    fc.option(roleOf('R-2'), { nil: undefined, freq: 2 }),
    fc.option(guests, { nil: undefined, freq: 2 }),
  )
  .map(([ready, ...own]) => [...ready, ...own.flatMap((role) => role ?? [])]);

/** A workspace: none to four projects, each with some of the people, and teams kept or not. */
export const spaces: fc.Arbitrary<RoleSpace> = fc
  .record({
    roles: keptRoles,
    count: fc.nat({ max: LISTED.length }),
    crews: fc.tuple(...LISTED.map(() => fc.subarray([...TEAM]))),
    teams: fc.option(
      fc.array(fc.record({ lead: fc.constantFrom(...TEAM), members: fc.subarray([...TEAM]) }), { maxLength: 2 }),
      { nil: undefined },
    ),
  })
  .map(({ roles, count, crews, teams }) => ({
    roles,
    projects: LISTED.slice(0, count).map((id, place) => ({ id, people: crews[place] ?? [] })),
    teams,
    people: TEAM,
  }));

/** The projects a role or an exception stands on. */
const places = fc.oneof(fc.constant('all' as const), fc.subarray([...NAMED]), fc.subarray([...LISTED]));

/** Roles given, each once, as a member's record holds them. */
const given: fc.Arbitrary<RoleGiven[]> = fc.uniqueArray(fc.record({ role: roleIds, projects: places }), {
  selector: ({ role }) => role,
  maxLength: 3,
});

/** Exceptions of a member's. */
const exceptions: fc.Arbitrary<RoleException[]> = fc.array(fc.record({ projects: places, can: rows(4) }), {
  maxLength: 2,
});

/** Who a drawn member is: on the team, or not on it; in, invited or gone. */
const seats = fc
  .record({
    person: fc.constantFrom('dana', 'nadia', 'omar', 'stranger', null),
    name: fc.constantFrom('dana', 'nadia'),
    state: fc.constantFrom('active', 'active', 'active', 'invited', 'left'),
  })
  .map(({ person, name, state }) => ({ person, state, email: makeEmail(person ?? name) }));

/** A member kept by a role's name, a role that is gone and the owner among them, with areas and projects set by hand. */
const byName: fc.Arbitrary<RoleMember> = fc
  .record({
    seat: seats,
    role: fc.oneof({ weight: 8, arbitrary: roleIds }, { weight: 1, arbitrary: fc.constant('owner') }),
    areas: fc.tuple(areaLevels, fc.subarray(['tasks', 'chart', 'load', 'timeOff', 'money', 'people', 'settings'])),
    projects: fc.option(places, { nil: undefined }),
  })
  .map(({ seat, role, areas: [levels, set], projects }) => {
    const areas = Object.fromEntries(Object.entries(levels).filter(([area]) => set.some((one) => one === area)));
    return { ...seat, role, access: { areas, projects } };
  });

/** A member kept by roles, the word they are kept by among them, whatever their roles say. */
const byRoles: fc.Arbitrary<RoleMember> = fc
  .record({ seat: seats, role: fc.constantFrom('member', 'member', 'client'), roles: given, except: exceptions })
  .map(({ seat, ...held }) => ({ ...seat, ...held }));

/** A member, whichever way they are kept. */
export const roleMembers: fc.Arbitrary<RoleMember> = fc.oneof(
  { weight: 2, arbitrary: byName },
  { weight: 3, arbitrary: byRoles },
);

/** What a member is given in place of what they had. */
export const givings = fc.record({ roles: given, except: exceptions });

/** One role in place of another, or none in its place. */
export const moves = fc.record({
  from: fc.constantFrom(...OFTEN, 'R-gone'),
  to: fc.option(roleIds, { nil: null, freq: 3 }),
});

/** Every role with every act for everyone but in some of the kinds: whoever may give much, and not all. */
const nearlyAll: fc.Arbitrary<Role> = fc.subarray([...ROLE_KINDS], { maxLength: 4 }).map((shut) => {
  const open = ROLE_KINDS.filter((kind) => !shut.includes(kind));
  const can = Object.fromEntries(open.map(({ id, acts }) => [id, { do: acts, whose: 'all' as const }]));
  return { id: 'R-giver', name: 'Giver', can };
});

/** A workspace and the one who gives there: anybody, or somebody whose role holds nearly every act, on some projects. */
export const givers: fc.Arbitrary<{ space: RoleSpace; giver: RoleMember }> = fc.oneof(
  fc.record({ space: spaces, giver: roleMembers }),
  fc
    .record({ space: spaces, role: nearlyAll, seat: seats, projects: places, except: exceptions })
    .map(({ space, role, seat, projects, except }) => ({
      space: { ...space, roles: [...space.roles, role] },
      giver: { ...seat, role: 'member', roles: [{ role: role.id, projects }], except },
    })),
);

/** The records of one member before and after a change: another record, the same person in or gone, or one that is not there. */
export const memberChanges: fc.Arbitrary<{ was: RoleMember | null; now: RoleMember | null }> = fc
  .record({
    was: roleMembers,
    now: roleMembers,
    held: givings,
    states: fc.tuple(fc.constantFrom('active', 'left'), fc.constantFrom('active', 'left')),
    how: fc.constantFrom('other', 'given', 'given', 'state', 'comes', 'goes'),
  })
  .map(({ was, now, held, states: [before, after], how }) => {
    const { email, person } = was;
    const kept = { ...was, state: before };
    if (how === 'comes') return { was: null, now };
    if (how === 'goes') return { was, now: null };
    if (how === 'state') return { was: kept, now: { ...was, state: after } };
    if (how === 'given') return { was: kept, now: { email, person, role: 'member', state: after, ...held } };
    return { was, now };
  });

/** Some members of a workspace. */
export const someMembers = fc.array(roleMembers, { maxLength: 4 });
