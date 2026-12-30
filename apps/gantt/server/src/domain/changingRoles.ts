// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change of a role makes of the workspace's roles and of who has them: one made, changed, brought back as it
 * came, or removed.
 *
 * @security who changes a role - judged on the roles and the seats as they are kept at that moment, whatever the change
 * says of itself: its id, the mark of a client and its source are never read from it
 */
import {
  adds,
  alters,
  changesRole,
  isReadyRole,
  may,
  memberMoved,
  readyRole,
  removes,
  roleBy,
  roleDiff,
  roleMark,
  roleSettled,
  type AccessFinding,
  type Role,
  type RoleAct,
  type RoleRows,
  type WorkspaceMember,
} from '@vikha/domain';
import { memberFor, NotAllowedError, type Roster } from './members.ts';
import { RoleBeyondError, RoleChangedError, RolePeopleLeftError, RoleRefusedError } from './roleRefusals.ts';
import { roleTold } from './rolesTold.ts';
import type { Judging } from './seatChanges.ts';
import { memberByEmail } from './team.ts';

/** The longest name of a role. */
const MAX_NAME = 40;

/** What a role's form was opened over. */
interface RoleOpened {
  readonly name: string | null;
  readonly can: RoleRows;
}

/** A change of a role as it is asked for. */
export type RoleAsked =
  | { readonly action: 'role.add'; readonly from: string | null; readonly name: string; readonly can: RoleRows }
  | {
      readonly action: 'role.edit';
      readonly id: string;
      readonly name: string;
      readonly can: RoleRows;
      readonly seen: RoleOpened;
    }
  | { readonly action: 'role.back'; readonly id: string; readonly seen: RoleOpened }
  | {
      readonly action: 'role.remove';
      readonly id: string;
      readonly seen: RoleOpened;
      /** The role its people get; null when it is said that nobody has it. */
      readonly to: string | null;
    };

/** The changes of a role that is there. */
type OfOne<Action extends RoleAsked['action']> = Extract<RoleAsked, { readonly action: Action }>;

/** What a change of a role leaves. */
export interface RoleChanged {
  /** The role as it is told after the change; a removed one as it was. */
  readonly role: Role;
  /** Whether the workspace keeps the role from then on: not one brought back as it came, nor one removed. */
  readonly isKept: boolean;
  /** The role before the change; null for one that is made. */
  readonly was: Role | null;
  /** Everybody who had a removed role, one who left too, with the role they have in its place. */
  readonly moved: readonly WorkspaceMember[];
}

/** Who changes the role, and what it is judged on. */
interface Making {
  readonly judging: Judging;
  readonly maker: WorkspaceMember;
}

/** Refuses with the first of these findings; nothing when there is none. */
function refuseFound([found]: readonly AccessFinding[]): void {
  if (found !== undefined) throw new RoleBeyondError(found);
}

/** Refuses one who may not do this with the roles. */
function refuseUnless(isTheirs: boolean, act: RoleAct): void {
  refuseFound(isTheirs ? [] : [{ kind: 'roles', act }]);
}

/** Refuses ticks that reach the people of one's teams, which the workspace does not keep. */
function refuseTeams(can: RoleRows, ...ids: readonly (string | null)[]): void {
  const isOfTeams = ids.includes('resources') || Object.values(can).some(({ whose }) => whose === 'people');
  if (isOfTeams) throw new RoleRefusedError('can', 'teams');
}

/** The name as it is kept: refused when it is empty, too long, or another role's in any letter case. */
function nameKept(roles: readonly Role[], asked: string, id: string | null): string {
  const name = asked.trim();
  if (name === '') throw new RoleRefusedError('name', 'empty');
  if (name.length > MAX_NAME) throw new RoleRefusedError('name', 'long');
  const isTaken = roles.some((role) => role.id !== id && role.name?.toLowerCase() === name.toLowerCase());
  if (isTaken) throw new RoleRefusedError('name', 'name-taken');
  return name;
}

/**
 * The role with this id, still as the form was opened over; refused with the one there now when it is not.
 *
 * @remarks
 * A ready role has no name of its own: what the page calls it is the page's.
 */
function asOpened(roles: readonly Role[], id: string, seen: RoleOpened): Role {
  const held = roleBy(roles, id);
  if (held === null) throw new RoleChangedError(null);
  const isNamedSo = isReadyRole(id) || held.name === seen.name;
  const isSame = isNamedSo && roleDiff(held, { can: seen.can, client: held.client }).length === 0;
  if (!isSame) throw new RoleChangedError(roleTold(held));
  return held;
}

/** An id that no role has and no member's record names. */
function idFrom(fresh: () => string, { roster, space }: Judging): string {
  const taken = new Set([...space.roles.map(({ id }) => id), ...roster.kept.map(({ role }) => role)]);
  let id = fresh();
  while (taken.has(id)) id = fresh();
  return id;
}

/** The role made as a copy of one there is, with its own name and ticks. */
function added({ judging, maker }: Making, asked: OfOne<'role.add'>, fresh: () => string): RoleChanged {
  const { space } = judging;
  refuseUnless(may(space, maker, { kind: 'roles', act: 'create' }), 'create');
  const { from, can } = asked;
  if (from === null || roleMark(space.roles, { id: '', from }) === null) throw new RoleRefusedError('from', 'gone');
  refuseTeams(can, from);
  const name = nameKept(space.roles, asked.name, null);
  const role = roleSettled(space.roles, { id: idFrom(fresh, judging), from, name, can });
  refuseFound(adds(space, maker, { was: null, role }));
  return { role, isKept: true, was: null, moved: [] };
}

/** Refuses ticks that give or take what the maker does not have, by the role itself or from anybody who has it. */
function refuseAltering({ judging: { roster, space }, maker }: Making, was: Role, role: Role): void {
  refuseFound(adds(space, maker, { was, role }));
  refuseFound(alters(space, maker, { members: seatsPlaced(roster), role }));
}

/** The role with other ticks, and another name when it is the workspace's own. */
function edited({ judging, maker }: Making, asked: OfOne<'role.edit'>): RoleChanged {
  const { space } = judging;
  refuseUnless(changesRole(space, maker, asked.id), 'change');
  const was = asOpened(space.roles, asked.id, asked.seen);
  refuseTeams(asked.can, asked.id);
  const name = isReadyRole(asked.id) ? null : nameKept(space.roles, asked.name, asked.id);
  const role = roleSettled(space.roles, { ...was, name, can: asked.can });
  refuseAltering({ judging, maker }, was, role);
  return { role, isKept: true, was, moved: [] };
}

/** The ready role as it comes with Vikha. */
function broughtBack({ judging, maker }: Making, { id, seen }: OfOne<'role.back'>): RoleChanged {
  const { space } = judging;
  refuseUnless(changesRole(space, maker, id), 'change');
  const was = asOpened(space.roles, id, seen);
  if (!isReadyRole(id)) throw new RoleRefusedError('id', 'own');
  const role = readyRole(id);
  refuseAltering({ judging, maker }, was, role);
  return { role, isKept: false, was, moved: [] };
}

/** The members kept, each on the place their address has on the team. */
function seatsPlaced({ team, kept }: Roster): WorkspaceMember[] {
  return kept.map((member) => ({ ...member, person: memberByEmail(team, member.email) }));
}

/** The seats of those who have the role, each with the other in its place. */
function movedSeats({ roster, space }: Judging, from: string, to: string): WorkspaceMember[] {
  return seatsPlaced(roster).flatMap((member) => {
    const now = memberMoved(space, member, { from, to });
    if (!('roles' in now)) return [];
    const except = now.except.length > 0 ? { except: now.except } : {};
    return now.roles.map(({ role, projects }) => ({ ...member, role, access: { projects, ...except } }));
  });
}

/** Refuses a role that cannot stand in place of the one removed: there is none, or it is of the other mark. */
function refuseReplacing(roles: readonly Role[], was: Role, to: string): void {
  const role = to === was.id ? null : roleBy(roles, to);
  if (role === null) throw new RoleRefusedError('to', 'gone');
  if ((role.client === true) !== (was.client === true)) throw new RoleRefusedError('to', 'mark');
  refuseTeams({}, to);
}

/** The role gone, its people with another. */
function removed({ judging, maker }: Making, { id, seen, to }: OfOne<'role.remove'>): RoleChanged {
  const { space, roster } = judging;
  refuseUnless(may(space, maker, { kind: 'roles', act: 'delete' }), 'delete');
  refuseUnless(changesRole(space, maker, id), 'change');
  const role = asOpened(space.roles, id, seen);
  if (isReadyRole(id)) throw new RoleRefusedError('id', 'ready');
  if (to !== null) refuseReplacing(space.roles, role, to);
  const people = roster.kept.filter((member) => member.role === id).length;
  if (to === null && people > 0) throw new RolePeopleLeftError(people);
  refuseFound(removes(space, maker, { members: seatsPlaced(roster), from: id, to }));
  return { role, isKept: false, was: role, moved: to === null ? [] : movedSeats(judging, id, to) };
}

/** A change of a role: who makes it, by their email, what is asked, and what gives the id of one that is made. */
export interface RoleMaking {
  readonly by: string;
  readonly asked: RoleAsked;
  readonly fresh: () => string;
}

/**
 * What the change makes of the roles, judged on these seats and roles.
 *
 * @throws NotAllowedError for somebody who is not in the workspace now; RoleBeyondError with the first thing the change
 * gives or takes that its maker does not have; RoleChangedError when the role is not as it was opened;
 * RoleRefusedError or RolePeopleLeftError when a field is wrong.
 */
export function roleChanged(judging: Judging, { by, asked, fresh }: RoleMaking): RoleChanged {
  const maker = memberFor(judging.roster, by);
  if (maker?.state !== 'active') throw new NotAllowedError('You are not in this workspace');
  const making = { judging, maker };
  switch (asked.action) {
    case 'role.add':
      return added(making, asked, fresh);
    case 'role.edit':
      return edited(making, asked);
    case 'role.back':
      return broughtBack(making, asked);
    case 'role.remove':
      return removed(making, asked);
  }
}
