// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's members of the workspace (`GET` and `PUT /api/members`,
 * `apps/gantt/server/src/interface/members.ts`) as the page's MembersStore.
 *
 * @remarks
 * Every answer is `{"members": [...]}`, everyone after the call; an answer holding a member the page cannot read is
 * refused whole.
 */
import {
  ACCESS_AREAS,
  type AccessArea,
  type AccessLevel,
  type AccessRole,
  type MemberAccess,
  type MemberRights,
  type MemberState,
  type WorkspaceMember,
} from '@vikha/domain';
import type { MembersStore } from '../application/ports.ts';
import { fieldOf, isTextOrNull, jsonRequest, listedIn, oneOf, readRequest } from './serverAnswer.ts';
import type { Fetch } from './serverAnswer.ts';

/** The roles the page knows. */
export const ROLES: readonly AccessRole[] = ['owner', 'manager', 'member', 'finance', 'client'];

/** The states the page knows. */
const STATES: readonly MemberState[] = ['invited', 'active', 'left'];

/** The levels the page knows. */
const LEVELS: readonly AccessLevel[] = ['none', 'view', 'edit'];

/** The areas changed by hand a value holds, when each is a known area at a known level. */
function areasOf(value: unknown): MemberAccess['areas'] | null {
  if (value === undefined) return undefined;
  const areas: Partial<Record<AccessArea, AccessLevel>> = {};
  for (const area of ACCESS_AREAS) {
    const level = fieldOf(value, area);
    if (level === undefined) continue;
    const known = oneOf(LEVELS, level);
    if (known === null) return null;
    areas[area] = known;
  }
  return areas;
}

/** The projects a value names: every one, or these. */
function projectsOf(value: unknown): MemberAccess['projects'] | null {
  if (value === undefined || value === 'all') return value;
  if (!Array.isArray(value)) return null;
  const listed: readonly unknown[] = value;
  return listed.every((id) => typeof id === 'string') ? listed.map(String) : null;
}

/** The access changed by hand a value holds, when it is one. */
function accessOf(value: unknown): MemberAccess | null {
  if (typeof value !== 'object' || value === null) return null;
  const [areas, projects] = [areasOf(fieldOf(value, 'areas')), projectsOf(fieldOf(value, 'projects'))];
  if (areas === null || projects === null) return null;
  return { ...(areas === undefined ? {} : { areas }), ...(projects === undefined ? {} : { projects }) };
}

/** The rights a value holds, when every field is there with its type. */
export function rightsOf(value: unknown): MemberRights | null {
  const [role, state] = [oneOf(ROLES, fieldOf(value, 'role')), oneOf(STATES, fieldOf(value, 'state'))];
  const access = accessOf(fieldOf(value, 'access'));
  return role === null || state === null || access === null ? null : { role, access, state };
}

/** The member a value holds, when every field is there with its type. */
export function memberOf(value: unknown): WorkspaceMember | null {
  const [email, person, rights] = [fieldOf(value, 'email'), fieldOf(value, 'person'), rightsOf(value)];
  if (rights === null || typeof email !== 'string' || !isTextOrNull(person)) return null;
  return { email, person, ...rights };
}

/** GET lists the members, PUT sets one's access. */
export function httpMembers(fetchFn: Fetch<'GET' | 'PUT'>): MembersStore {
  return {
    list: async () => listedIn(await fetchFn('/api/members', readRequest('GET')), 'members', memberOf),
    save: async (member, note) =>
      listedIn(await fetchFn('/api/members', jsonRequest('PUT', { member, note })), 'members', memberOf),
  };
}
