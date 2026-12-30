// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A role: a name and the rows ticked in it, and nothing else of it gives a right.
 *
 * @remarks
 * A workspace keeps the ready roles it changed and the roles of its own. A kind that a role does not hold is closed.
 */
import {
  COMES,
  COMES_REACHING,
  FOR_CLIENTS,
  ROLE_KINDS,
  ROLE_REACHES,
  ROLES_READY,
  type ReadyRole,
  type RoleAct,
  type RoleKind,
  type RoleKindRow,
  type RoleWhose,
} from './roleKinds.ts';

/** What a role does with a kind of data and whose records it reaches; with no act the kind is closed. */
export interface RoleRow {
  readonly do: readonly RoleAct[];
  readonly whose: RoleWhose;
}

/** The rows ticked, by kind. */
export type RoleRows = Readonly<Partial<Record<RoleKind, RoleRow>>>;

/** What a role opens: its rows, and whether it is a client's, which holds only what can be opened to a client. */
export interface RoleOpens {
  readonly can: RoleRows;
  readonly client?: true | undefined;
}

/** A role as a workspace keeps it. */
export interface Role extends RoleOpens {
  readonly id: string;
  /** What the workspace calls it; null for a ready one, named in the reader's language. */
  readonly name: string | null;
  /** The role it was copied from. */
  readonly from?: string | undefined;
}

/** One difference between two states of a role: an act ticked or unticked, another reach, another mark of a client. */
export type RoleDifference =
  | { readonly kind: RoleKind; readonly act: RoleAct; readonly on: boolean }
  | { readonly kind: RoleKind; readonly whose: RoleWhose }
  | { readonly client: boolean };

/** Whether the id is a ready role's. */
export function isReadyRole(id: string): id is ReadyRole {
  return ROLES_READY.some((ready) => ready === id);
}

/** The kind's reach until another is chosen: the role's projects, or every record where the kind has none by project. */
function usualReach({ whose }: RoleKindRow): RoleWhose {
  return whose.includes('projects') ? 'projects' : 'all';
}

/** The acts the kind offers in such a role. */
function actsOffered({ client }: RoleOpens, { id, acts }: RoleKindRow): readonly RoleAct[] {
  return client === true ? (FOR_CLIENTS[id] ?? []) : acts;
}

/** The reaches the kind offers in such a role: a client's never goes past the projects it is given on. */
function reachesOffered({ client }: RoleOpens, { whose }: RoleKindRow): readonly RoleWhose[] {
  return client === true && whose.includes('projects') ? ['projects'] : whose;
}

/**
 * The role's row of a kind, closed when the role does not hold it.
 *
 * @remarks
 * A reach the kind does not have is read as the widest of its own that is no wider; with none such the row is closed.
 */
export function roleRow(role: RoleOpens, kind: RoleKindRow): RoleRow {
  const kept = role.can[kind.id];
  const closed: RoleRow = { do: [], whose: usualReach(kind) };
  if (kept === undefined) return closed;
  const widest = ROLE_REACHES.indexOf(kept.whose);
  const whose = reachesOffered(role, kind).find((reach) => ROLE_REACHES.indexOf(reach) >= widest);
  if (whose === undefined) return closed;
  return { do: actsOffered(role, kind).filter((act) => kept.do.includes(act)), whose };
}

/** The mark of a client's role, to spread into a role. */
function markOf(isClient: boolean): Pick<RoleOpens, 'client'> {
  return isClient ? { client: true } : {};
}

/** A ready role as it comes with Vikha. */
export function readyRole(id: ReadyRole): Role {
  const held = ROLE_KINDS.flatMap((kind): [RoleKind, RoleRow][] => {
    const acts = COMES[id][kind.id];
    return acts ? [[kind.id, { do: acts, whose: COMES_REACHING[id]?.[kind.id] ?? usualReach(kind) }]] : [];
  });
  return { id, name: null, can: Object.fromEntries(held), ...markOf(id === 'client') };
}

/**
 * Whether a role about to be saved is a client's, by what the workspace has: the role of its id, else the one it is
 * copied from; null when there is neither.
 *
 * @security who saves a role - what the draft says of itself does not count, so a save neither gains the mark nor loses it
 */
export function roleMark(kept: readonly Role[], { id, from }: Pick<Role, 'id' | 'from'>): boolean | null {
  for (const asked of [id, from]) {
    if (asked !== undefined && isReadyRole(asked)) return asked === 'client';
    const source = kept.find((role) => role.id === asked);
    if (source) return source.client === true;
  }
  return null;
}

/**
 * A role about to be saved, put right: its mark by what the workspace has, its rows by what such a role offers.
 *
 * @remarks
 * One of no known source is read as a team's role, so that none of its rows is passed over.
 */
export function roleSettled(kept: readonly Role[], draft: Role): Role {
  const { id, name, from } = draft;
  const role: Role = { id, name, from, can: draft.can, ...markOf(roleMark(kept, draft) === true) };
  const held = ROLE_KINDS.filter((kind) => role.can[kind.id] !== undefined && actsOffered(role, kind).length > 0);
  return { ...role, can: Object.fromEntries(held.map((kind) => [kind.id, roleRow(role, kind)])) };
}

/** The ready roles as they come, made once: they are asked for on every question of a right. */
const COME: ReadonlyMap<string, Role> = new Map(ROLES_READY.map((id) => [id, readyRole(id)]));

/** What the role of this id opens in the workspace; null when there is no such role. */
export function roleOpens(kept: readonly Role[], id: string): RoleOpens | null {
  const role = kept.find((one) => one.id === id);
  const come = COME.get(id);
  if (!come) return role ?? null;
  return role ? { can: role.can, client: come.client } : come;
}

/** A ready role as the workspace has it: as it came, or as it was changed there. */
function readyIn(kept: readonly Role[], id: ReadyRole): Role {
  const role = kept.find((one) => one.id === id);
  return role ? roleSettled(kept, role) : readyRole(id);
}

/** The role of this id as the workspace has it; null when there is none. */
export function roleBy(kept: readonly Role[], id: string): Role | null {
  return isReadyRole(id) ? readyIn(kept, id) : (kept.find((role) => role.id === id) ?? null);
}

/** The workspace's roles: the ready ones as it has them, then its own. */
export function rolesOf(kept: readonly Role[]): Role[] {
  return [...ROLES_READY.map((id) => readyIn(kept, id)), ...kept.filter(({ id }) => !isReadyRole(id))];
}

/**
 * What a draft opens and closes against the role it changes; nothing when they are the same.
 *
 * @remarks
 * The draft's rows are read under the role's own mark, so that a draft that says another of itself hides none of them.
 */
export function roleDiff(was: RoleOpens, draft: RoleOpens): RoleDifference[] {
  const target: RoleOpens = { can: draft.can, client: was.client };
  const rows = ROLE_KINDS.flatMap((kind) => rowDiff(kind, roleRow(was, kind), roleRow(target, kind)));
  const isClient = draft.client === true;
  return isClient === (was.client === true) ? rows : [...rows, { client: isClient }];
}

/** What differs between two rows of a kind; the reach only where both are open. */
function rowDiff({ id, acts }: RoleKindRow, before: RoleRow, after: RoleRow): RoleDifference[] {
  const turned = acts.filter((act) => before.do.includes(act) !== after.do.includes(act));
  const ticks = turned.map((act) => ({ kind: id, act, on: after.do.includes(act) }));
  const isOpen = before.do.length > 0 && after.do.length > 0;
  return isOpen && before.whose !== after.whose ? [...ticks, { kind: id, whose: after.whose }] : ticks;
}
