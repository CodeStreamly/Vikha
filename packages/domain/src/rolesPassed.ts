// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a person may make a change of somebody's access: what the change gives and what it takes away is theirs.
 *
 * @remarks
 * The change is judged by what the rules of rights answer before and after it, and by what the record newly carries,
 * which may count later, when another role comes or goes.
 *
 * @invariant Nobody gives or takes away what they do not have themselves, by a role, an exception or a role's removal.
 */
import type { ProjectsSeen } from './access.ts';
import { judgedOf, placesOf, type Judged, type MemberChange } from './accessChange.ts';
import {
  covers,
  rolesKept,
  type MemberByRoles,
  type RoleException,
  type RoleMember,
  type RoleSpace,
} from './memberRoles.ts';
import { memberMoved, type RoleMove } from './membersKept.ts';
import { gives, hasRoleOn, seesProjectByRoles, type RightSource } from './rights.ts';
import { lacks, type RoleLack, type RoleTransfer } from './rolesGiven.ts';
import { ROLE_KINDS, type RoleKind, type RoleWhose } from './roleKinds.ts';
import { roleBy, roleRow, type Role, type RoleRow } from './roles.ts';

/**
 * Why a change is refused: an act the person does not have, a project they do not see, a role the workspace does not
 * have, an exception where the member has no role, or the owner's place, which is only handed over.
 */
export type AccessFinding =
  RoleLack | { readonly project: string } | { readonly role: string } | { readonly except: RoleKind };

/** The projects the member comes to see, or their record newly names, that the giver does not see. */
function projectsUnseen({ space, giver, before, after, lots }: Judged): AccessFinding[] {
  const isNamed = (member: MemberByRoles, project: string): boolean =>
    placesOf(member).some((projects) => covers(projects, project));
  const isNew = (is: (member: MemberByRoles) => boolean): boolean => is(after) && !is(before);
  return lots
    .filter(
      ([project]) =>
        !seesProjectByRoles(space, giver, project) &&
        (isNew((member) => isNamed(member, project)) || isNew((member) => seesProjectByRoles(space, member, project))),
    )
    .flatMap((lot) => lot.map((project) => ({ project })));
}

/** Of these places, one project for each lot they hold. */
function lotsIn(lots: Judged['lots'], projects: ProjectsSeen): string[] {
  return lots.map(([project]) => project).filter((project) => covers(projects, project));
}

/** The act as a finding when the giver lacks it; what stands on no project is not asked about. */
function lacked({ space, giver }: Judged, transfer: RoleTransfer): RoleLack[] {
  return transfer.projects.length > 0 && lacks(space, giver, transfer)
    ? [{ kind: transfer.kind, act: transfer.act }]
    : [];
}

/** What the roles newly given carry; a row that reaches further than a role's projects is asked on every one. */
function rolesCarried(judged: Judged): AccessFinding[] {
  const { space, before, after, lots, isLeaving } = judged;
  return after.roles.flatMap(({ role: id, projects }): AccessFinding[] => {
    const had = before.roles.filter(({ role }) => role === id);
    const newly = lotsIn(lots, projects).filter((project) => !had.some((one) => covers(one.projects, project)));
    const role = roleBy(space.roles, id);
    if (newly.length === 0) return [];
    if (!role) return isLeaving ? [] : [{ role: id }];
    return ROLE_KINDS.flatMap((kind) => {
      const { do: acts, whose } = roleRow(role, kind);
      const asked = whose === 'all' || whose === 'people' ? lotsIn(lots, 'all') : newly;
      return acts.flatMap((act) => lacked(judged, { kind: kind.id, act, whose, projects: asked }));
    });
  });
}

/** Whether two rows are written the same. */
function isSameRow(one: RoleRow | undefined, other: RoleRow): boolean {
  return one?.whose === other.whose && one.do.join() === other.do.join();
}

/** What the rows of exceptions that are new or changed carry, and those put where the member has no role. */
function exceptionsCarried(judged: Judged): AccessFinding[] {
  const { space, before, after, lots, stood } = judged;
  return after.except.flatMap((exception) =>
    ROLE_KINDS.flatMap((kind): AccessFinding[] => {
      const row = exception.can[kind.id];
      if (row === undefined) return [];
      const isAmong = (exceptions: readonly RoleException[], project: string): boolean =>
        exceptions.some(
          ({ projects, can }) =>
            (projects === 'all') === (exception.projects === 'all') &&
            covers(projects, project) &&
            isSameRow(can[kind.id], row),
        );
      const newly = lotsIn(lots, exception.projects).filter((project) => !isAmong(before.except, project));
      const isBare = (project: string): boolean => exception.projects !== 'all' && !hasRoleOn(space, after, project);
      const isMisplaced = newly.some((project) => isBare(project) && !isAmong(stood, project));
      const { do: acts, whose } = roleRow(exception, kind);
      const asked = newly.filter((project) => !isBare(project));
      const carried = acts.flatMap((act) => lacked(judged, { kind: kind.id, act, whose, projects: asked }));
      return isMisplaced ? [{ except: kind.id }, ...carried] : carried;
    }),
  );
}

/** The reaches of the first sources that the second do not hold. */
function reachesBeyond(sources: readonly RightSource[], others: readonly RightSource[]): RoleWhose[] {
  const isHeld = (reach: RoleWhose): boolean => others.some(({ whose }) => whose === reach || whose === 'all');
  return sources.map(({ whose }) => whose).filter((reach) => !isHeld(reach));
}

/** A member's record and the roles it is read with. */
interface Standing {
  readonly space: RoleSpace;
  readonly member: RoleMember;
}

/** The acts that appear, go or reach otherwise on a project between two standings of a member. */
function actsMoved(judged: Judged, project: string, [one, other]: readonly [Standing, Standing]): RoleLack[] {
  const asks = ROLE_KINDS.flatMap(({ id, acts }) => acts.map((act) => ({ kind: id, act })));
  return asks.flatMap((ask) => {
    const had = gives(one.space, one.member, { ...ask, project });
    const has = gives(other.space, other.member, { ...ask, project });
    const reaches = [...reachesBeyond(has, had), ...reachesBeyond(had, has)];
    return reaches.flatMap((whose) => lacked(judged, { ...ask, whose, projects: [project] }));
  });
}

/** The acts that move on a project, by all the member has and by their roles alone. */
function rightsMoved(judged: Judged, project: string): RoleLack[] {
  const { space, before, after } = judged;
  const pairs = [
    [before, after],
    [
      { ...before, except: [] },
      { ...after, except: [] },
    ],
  ] as const;
  return pairs.flatMap(([one, other]) =>
    actsMoved(judged, project, [
      { space, member: one },
      { space, member: other },
    ]),
  );
}

/** The findings, each once. */
function eachOnce(findings: readonly AccessFinding[]): AccessFinding[] {
  return [...new Map(findings.map((finding) => [JSON.stringify(finding), finding])).values()];
}

/**
 * What a change of a member's access gives or takes away that is not the giver's to give; nothing when they may save it.
 *
 * @remarks
 * Being there is part of the change: taking the access away and giving it back are one question. A record that is
 * changed in the same save as its person leaves is asked about too, since it counts once they are back.
 *
 * @security who changes a member's access - asked before every save of a member, whatever is changed in it
 */
export function passes(space: RoleSpace, giver: RoleMember, change: MemberChange): AccessFinding[] {
  const judged = judgedOf(space, giver, change);
  const { before, after, lots, isLeaving } = judged;
  const owner = after.role === 'owner' && before.role !== 'owner' ? [{ role: 'owner' }] : [];
  const later = isLeaving && change.now ? passes(space, giver, { was: leftBy(change.was), now: change.now }) : [];
  return eachOnce([
    ...owner,
    ...projectsUnseen(judged),
    ...rolesCarried(judged),
    ...exceptionsCarried(judged),
    ...lots.flatMap(([project]) => rightsMoved(judged, project)),
    ...later,
  ]);
}

/** The record as one of a person who left. */
function leftBy(member: RoleMember | null): RoleMember | null {
  return member && { ...member, state: 'left' };
}

/** A role's removal: the members of the workspace, the role that goes and the one its people get. */
interface RoleRemoval extends RoleMove {
  readonly members: readonly RoleMember[];
}

/**
 * What the removal of a role gives or takes away that is not the giver's: the findings of the first person it is
 * refused for; nothing when they may remove it.
 *
 * @remarks
 * Each person who has the role is asked about, one who left too.
 */
export function removes(space: RoleSpace, giver: RoleMember, { members, from, to }: RoleRemoval): AccessFinding[] {
  if (giver.role === 'owner') return [];
  for (const was of members) {
    const found = passes(space, giver, { was, now: memberMoved(space, was, { from, to }) });
    if (found.length > 0) return found;
  }
  return [];
}

/** A change of a role's ticks: the members of the workspace, and the role as it becomes. */
interface RoleAltered {
  readonly members: readonly RoleMember[];
  readonly role: Role;
}

/**
 * What a change of a role gives to those who have it, or takes from them, that is not the giver's: the findings of the
 * first person it is refused for; nothing when they may make it.
 *
 * @remarks
 * An area set by hand beside a role reaches as far as the role's row, so a row with no act moves rights too. One who
 * left is asked about as if they were in.
 */
export function alters(space: RoleSpace, giver: RoleMember, { members, role }: RoleAltered): AccessFinding[] {
  if (giver.role === 'owner') return [];
  const changed: RoleSpace = { ...space, roles: [...space.roles.filter(({ id }) => id !== role.id), role] };
  for (const kept of members.filter((one) =>
    rolesKept(space.roles, one).roles.some((given) => given.role === role.id),
  )) {
    const member: RoleMember = { ...kept, state: 'active' };
    const judged = judgedOf(space, giver, { was: member, now: member });
    const sides = [
      { space, member },
      { space: changed, member },
    ] as const;
    const found = eachOnce(judged.lots.flatMap(([project]) => actsMoved(judged, project, sides)));
    if (found.length > 0) return found;
  }
  return [];
}
