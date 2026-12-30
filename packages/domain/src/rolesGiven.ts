// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who may give and take what a role opens: nobody more than they have themselves, and nobody to themselves.
 */
import type { ProjectsSeen } from './access.ts';
import { everyProject, isMine, rolesKept, type RoleAsk, type RoleMember, type RoleSpace } from './memberRoles.ts';
import { gives, may } from './rights.ts';
import { ROLE_KINDS, type RoleAct, type RoleKind, type RoleWhose } from './roleKinds.ts';
import { roleRow, roleSettled, type Role, type RoleOpens, type RoleRow } from './roles.ts';

/** An act of a kind that a person does not have themselves, so they neither give it nor take it away. */
export interface RoleLack {
  readonly kind: RoleKind;
  readonly act: RoleAct;
}

/** An act that is given or taken away, with whose records it reaches, on these projects. */
export interface RoleTransfer extends RoleLack {
  readonly whose: RoleWhose;
  readonly projects: readonly string[];
}

/** A role to be given, and where; on every project when none are said. */
interface RoleOffer {
  readonly role: Role;
  readonly projects?: ProjectsSeen | undefined;
}

/** A change of a role: as it was, null for one that is made, and the draft of what it becomes. */
interface RoleChange extends RoleOffer {
  readonly was: Role | null;
}

/**
 * Whether the person lacks an act, as far as it reaches, on any of the projects.
 *
 * @remarks
 * Of one's own, everybody has what is theirs already; any other act on it takes having the act somewhere. The people
 * of one's own teams are others for each person, so that reach takes having the act for everyone.
 */
export function lacks(space: RoleSpace, giver: RoleMember, { kind, act, whose, projects }: RoleTransfer): boolean {
  const ask: RoleAsk = { kind, act };
  if (whose === 'own') return !isMine(ask) && !may(space, giver, ask);
  const isHeld = (project: string): boolean =>
    gives(space, giver, { ...ask, project }).some(
      (source) => source.whose === 'all' || (source.whose === whose && whose !== 'people'),
    );
  return !projects.every(isHeld);
}

/** One state of a role beside another: what is the same in both is not asked about. */
interface Compared {
  readonly role: RoleOpens;
  readonly beside: RoleOpens;
  readonly projects: ProjectsSeen | undefined;
}

/** Whether a row holds an act that the other does not, or not so for as many. */
function isMoved(row: RoleRow, beside: RoleRow, act: RoleAct): boolean {
  return !beside.do.includes(act) || (beside.whose !== 'all' && beside.whose !== row.whose);
}

/** What of a role, read as it stands, the person does not have themselves. */
function lackedOf(space: RoleSpace, giver: RoleMember, { role, beside, projects = 'all' }: Compared): RoleLack[] {
  const asked = projects === 'all' ? everyProject(space) : projects;
  return ROLE_KINDS.flatMap((kind) => {
    const row = roleRow(role, kind);
    const other = roleRow(beside, kind);
    return row.do
      .filter((act) => isMoved(row, other, act))
      .filter((act) => lacks(space, giver, { kind: kind.id, act, whose: row.whose, projects: asked }))
      .map((act) => ({ kind: kind.id, act }));
  });
}

/**
 * What a role opens that a member may not give, as they do not have it themselves; nothing when they may give it.
 *
 * @security who gives a role - the draft is read as it would be saved, so what it says of itself hides none of its rows
 */
export function beyond(space: RoleSpace, giver: RoleMember, { role, projects }: RoleOffer): RoleLack[] {
  return lackedOf(space, giver, { role: roleSettled(space.roles, role), beside: { can: {} }, projects });
}

/**
 * What a change of a role gives or takes away that its maker does not have themselves; nothing when they may save it.
 *
 * @remarks
 * What stays as it is is neither given nor taken. A ready role brought back is a change like any other.
 */
export function adds(space: RoleSpace, maker: RoleMember, { was, role, projects }: RoleChange): RoleLack[] {
  const after = roleSettled(space.roles, role);
  const before: RoleOpens = was ? roleSettled(space.roles, was) : { can: {} };
  const given = lackedOf(space, maker, { role: after, beside: before, projects });
  const taken = lackedOf(space, maker, { role: before, beside: after, projects });
  const isGiven = ({ kind, act }: RoleLack): boolean => given.some((lack) => lack.kind === kind && lack.act === act);
  return [...given, ...taken.filter((lack) => !isGiven(lack))];
}

/** Whether a member may change a role: the owner any, another who may change roles any but one they have themselves. */
export function changesRole(space: RoleSpace, member: RoleMember, role: string): boolean {
  if (member.role === 'owner') return true;
  const isTheirs = rolesKept(space.roles, member).roles.some((given) => given.role === role);
  return !isTheirs && may(space, member, { kind: 'roles', act: 'change' });
}

/** What tells one member from another: their id on the team, else the email they sign in by. */
function memberKey({ person, email }: RoleMember): string {
  return person ?? `email:${email.toLowerCase()}`;
}

/**
 * Whether a person may give and take another's roles: the owner anybody's, one who may change roles anybody's but
 * their own and the owner's.
 */
export function assigns(space: RoleSpace, giver: RoleMember, member: RoleMember): boolean {
  if (member.role === 'owner') return false;
  if (giver.role === 'owner') return true;
  return memberKey(giver) !== memberKey(member) && may(space, giver, { kind: 'roles', act: 'change' });
}
