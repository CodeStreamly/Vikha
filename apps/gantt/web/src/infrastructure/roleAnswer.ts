// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading a role, and what a member was given, out of the server's answers (`apps/gantt/server/src/domain/rolesTold.ts`),
 * in the words GanttApp takes them in.
 */
import { ROLE_KINDS } from '@vikha/domain';
import type {
  MemberException,
  MemberRole,
  RoleAct,
  RoleKind,
  RoleTable,
  RoleWhose,
  WorkspaceRole,
} from '../../../design-system/index.d.ts';
import { ROLE_WORDS } from '../application/members.ts';
import type { GivenTold } from '../application/teamPorts.ts';
import { everyOf, fieldOf, oneOf, textOf } from './serverAnswer.ts';

/** The kinds of data, the acts and the reaches the page knows. */
const KINDS: readonly RoleKind[] = ROLE_KINDS.map(({ id }) => id);
const ACTS: readonly RoleAct[] = ['see', 'create', 'change', 'delete', 'decide'];
const REACHES: readonly RoleWhose[] = ['all', 'projects', 'people', 'own'];

/** The projects a value names: every one, or these; null when it names none so. */
export function projectsIn(value: unknown): 'all' | string[] | null {
  return value === 'all' ? value : everyOf(value, (id) => (typeof id === 'string' ? id : null));
}

/** The row of a kind, by what is done and whose records it reaches; null when the page does not know one of them. */
function rowIn([kind, value]: readonly [string, unknown]): RoleTable | null {
  const known = oneOf(KINDS, kind);
  const acts = everyOf(fieldOf(value, 'do'), (act) => oneOf(ACTS, act));
  const whose = oneOf(REACHES, fieldOf(value, 'whose'));
  return known === null || acts === null || whose === null ? null : { [known]: { do: acts, whose } };
}

/** The rows a value holds under `can`; null when it holds none, or one the page cannot read. */
function rowsIn(value: unknown): RoleTable | null {
  const can = fieldOf(value, 'can');
  if (typeof can !== 'object' || can === null) return null;
  const rows = everyOf(Object.entries(can), (entry) =>
    Array.isArray(entry) ? rowIn([String(entry[0]), entry[1]]) : null,
  );
  return rows?.reduce((all, row) => ({ ...all, ...row }), {}) ?? null;
}

/** The role a value is; null when it is none. */
export function roleIn(value: unknown): WorkspaceRole | null {
  const [id, can] = [textOf(value, 'id'), rowsIn(value)];
  if (id === null || can === null) return null;
  const [from, name] = [textOf(value, 'from'), textOf(value, 'name')];
  return {
    id,
    ...(from === null ? {} : { from }),
    ...(name === null ? {} : { name }),
    can,
    ...(fieldOf(value, 'client') === true ? { client: true } : {}),
  };
}

/** The roles an answer lists; nothing from a server that keeps none, null when one is no role. */
export function rolesTold(value: unknown): { readonly roles?: WorkspaceRole[] } | null {
  const listed = fieldOf(value, 'roles');
  if (listed === undefined) return {};
  const roles = everyOf(listed, roleIn);
  return roles && { roles };
}

/** A role given, with its projects; null when the value is none. */
function givenIn(value: unknown): MemberRole | null {
  const [role, projects] = [textOf(value, 'role'), projectsIn(fieldOf(value, 'projects'))];
  return role === null || projects === null ? null : { role, projects };
}

/** An exception to the roles, with its projects; null when the value is none. */
function exceptionIn(value: unknown): MemberException | null {
  const [projects, can] = [projectsIn(fieldOf(value, 'projects')), rowsIn(value)];
  return projects === null || can === null ? null : { projects, can };
}

/** The exceptions a value lists; null when it lists none, or one the page cannot read. */
export function exceptionsIn(value: unknown): MemberException[] | null {
  return everyOf(value, exceptionIn);
}

/** What a value says a member was given; nothing from a server that tells no roles, null when it cannot be read. */
export function givenTold(value: unknown): { readonly given?: GivenTold } | null {
  if (fieldOf(value, 'roles') === undefined) return {};
  const [word, roles] = [oneOf(ROLE_WORDS, fieldOf(value, 'word')), everyOf(fieldOf(value, 'roles'), givenIn)];
  const except = exceptionsIn(fieldOf(value, 'except'));
  if (word === null || roles === null || except === null) return null;
  return { given: { word, roles, except, ...(fieldOf(value, 'roleGone') === true ? { roleGone: true } : {}) } };
}
