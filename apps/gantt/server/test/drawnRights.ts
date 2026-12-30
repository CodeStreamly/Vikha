// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One person's rights over a drawn plan, their role's ticks drawn at random, for the tests that hold what is sent and
 * taken for every role there can be.
 */
import { fc } from '@fast-check/vitest';
import {
  ROLE_KINDS,
  type ProjectsSeen,
  type Role,
  type RoleAct,
  type RoleException,
  type RoleKind,
  type RoleMember,
  type RoleRows,
  type RoleSpace,
} from '@vikha/domain';
import { Rights, spaceOf, type PlanGround } from '../src/domain/rights.ts';
import { PROJECTS, someProjects } from './drawnAccess.ts';
import { PEOPLE } from './drawnPlans.ts';
import { rows } from './drawnRoles.ts';

/** A person: the rows of their one role, the projects it is given on, what is different for them on some, and who they are. */
export interface Ticked {
  readonly can: RoleRows;
  readonly projects: ProjectsSeen;
  readonly except?: readonly RoleException[];
  readonly person: string | null;
}

/** An act of a kind. */
export type Tick = readonly [RoleKind, RoleAct];

/** Anybody: rows of up to every kind, on every project or some, one of the plan's people or nobody of it. */
export const ticked: fc.Arbitrary<Ticked> = fc.record({
  can: rows(ROLE_KINDS.length * 2),
  projects: fc.oneof(fc.constant('all' as const), someProjects),
  person: fc.option(fc.constantFrom(...PEOPLE)),
});

/** Anybody, with up to two exceptions of rows of their own on some projects. */
export const excepted: fc.Arbitrary<Ticked> = fc
  .tuple(ticked, fc.array(fc.record({ projects: someProjects, can: rows(ROLE_KINDS.length) }), { maxLength: 2 }))
  .map(([one, except]) => ({ ...one, except }));

/** Every tick there is. */
const TICKS = ROLE_KINDS.flatMap(({ id, acts }) => acts.map((act): Tick => [id, act]));

/** Some of the ticks. */
export const someTicks = fc.subarray(TICKS);

/** The workspace this person is in, and their record there. */
export function heldBy(
  ground: PlanGround,
  { can, projects, person, except = [] }: Ticked,
): readonly [RoleSpace, RoleMember] {
  const role: Role = { id: 'R-1', name: 'Drawn', can };
  const kept = { email: '', person, state: 'active' as const, role: 'member' as const, except };
  return [spaceOf(ground, [role]), { ...kept, roles: [{ role: role.id, projects }] }];
}

/** What this person may do over the plan. */
export function rightsOf(ground: PlanGround, one: Ticked): Rights {
  return new Rights(...heldBy(ground, one));
}

/** The person with these ticks taken out of their role. */
export function withoutTicks(one: Ticked, taken: readonly Tick[]): Ticked {
  const left = new Map<RoleKind, NonNullable<RoleRows[RoleKind]>>();
  for (const { id } of ROLE_KINDS) {
    const row = one.can[id];
    if (row === undefined) continue;
    const kept = row.do.filter((act) => !taken.some(([kind, gone]) => kind === id && gone === act));
    left.set(id, { ...row, do: kept });
  }
  return { ...one, can: Object.fromEntries(left) };
}

/** The person with these projects taken away: of every project, those left are the others. */
export function withoutProjects(one: Ticked, taken: readonly string[]): Ticked {
  const held = one.projects === 'all' ? PROJECTS : one.projects;
  return { ...one, projects: held.filter((project) => !taken.includes(project)) };
}
