// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of a member's access, laid out to be judged: the two records as of people who are in, and the projects it
 * is asked on.
 */
import type { ProjectsSeen } from './access.ts';
import {
  covers,
  everyProject,
  rolesKept,
  type MemberByRoles,
  type RoleException,
  type RoleMember,
  type RoleSpace,
} from './memberRoles.ts';

/** A change of a member's record; null where there is none: before they came, or after they are gone. */
export interface MemberChange {
  readonly was: RoleMember | null;
  readonly now: RoleMember | null;
}

/** The two records compared, both read as people who are in, and what the change is judged on. */
export interface Judged {
  readonly space: RoleSpace;
  readonly giver: RoleMember;
  readonly before: MemberByRoles;
  readonly after: MemberByRoles;
  /** The projects, those that every record names alike together: what is said of one is said of its lot. */
  readonly lots: readonly (readonly [string, ...string[]])[];
  /** What an exception that stood already is compared with when the person comes or leaves. */
  readonly stood: readonly RoleException[];
  /** The person is there on one side of the change only. */
  readonly isTurn: boolean;
  readonly isLeaving: boolean;
}

/** The record of somebody with no role, which one who comes is compared with, and one who leaves. */
const NOBODY: MemberByRoles = { email: '', person: null, role: 'member', state: 'active', roles: [], except: [] };

/** A record as one of a person who is in, by their roles. */
function asActive(space: RoleSpace, member: RoleMember | null): MemberByRoles {
  if (!member) return NOBODY;
  const { email, person, role } = member;
  return { email, person, role, state: 'active', ...rolesKept(space.roles, member) };
}

/** Whether the person has access by the record: there is one, and they have not left. */
function isThere(member: RoleMember | null): boolean {
  return member !== null && member.state !== 'left';
}

/** All the places a record names. */
export function placesOf({ roles, except }: Pick<MemberByRoles, 'roles' | 'except'>): ProjectsSeen[] {
  return [...roles, ...except].map(({ projects }) => projects);
}

/** The projects there are, are named by the two records or are still to come, in lots that all three records name alike. */
function lotsOf(space: RoleSpace, giver: RoleMember, records: readonly MemberByRoles[]): Judged['lots'] {
  const changed = records.flatMap(placesOf);
  const places = [...changed, ...placesOf(rolesKept(space.roles, giver))];
  const named = changed.flatMap((projects) => (projects === 'all' ? [] : projects));
  const lots = new Map<string, [string, ...string[]]>();
  for (const project of new Set([...everyProject(space), ...named])) {
    const key = places.map((projects) => (covers(projects, project) ? '1' : '0')).join('');
    const lot = lots.get(key);
    if (lot) lot.push(project);
    else lots.set(key, [project]);
  }
  return [...lots.values()];
}

/** The two sides of a change; one who leaves is judged by the same measure as one who comes, so that both are one question. */
export function judgedOf(space: RoleSpace, giver: RoleMember, { was, now }: MemberChange): Judged {
  const isTurn = isThere(was) !== isThere(now);
  const isLeaving = isTurn && isThere(was);
  const before = isTurn ? NOBODY : asActive(space, was);
  const after = asActive(space, isLeaving ? was : now);
  const stood = isTurn ? asActive(space, was).except : [];
  return { space, giver, before, after, lots: lotsOf(space, giver, [before, after]), stood, isTurn, isLeaving };
}
