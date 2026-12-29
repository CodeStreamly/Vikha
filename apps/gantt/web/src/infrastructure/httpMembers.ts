// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's members of the workspace (`GET` and `PUT /api/members`,
 * `apps/gantt/server/src/interface/members.ts`) as the page's MembersStore.
 *
 * @remarks
 * Every answer is `{"members": [...], "roles": [...]}`, everyone after the call and the workspace's roles; an answer
 * holding one of either that the page cannot read is refused whole.
 */
import {
  AREAS_BY_HAND,
  type AccessArea,
  type AccessLevel,
  type MemberAccess,
  type MemberState,
  type RoleAccess,
} from '@vikha/domain';
import type { MembersStore, TeamListed, TeamMember, TeamRights } from '../application/teamPorts.ts';
import { exceptionsIn, givenTold, rolesTold } from './roleAnswer.ts';
import {
  answered,
  everyOf,
  fieldOf,
  isTextOrNull,
  jsonRequest,
  oneOf,
  projectsOf,
  readRequest,
  textOf,
} from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The states the page knows. */
const STATES: readonly MemberState[] = ['invited', 'active', 'left'];

/** The levels the page knows. */
const LEVELS: readonly AccessLevel[] = ['none', 'view', 'edit'];

/** The areas changed by hand a value holds, when each is a known area at a known level. */
function areasOf(value: unknown): NonNullable<MemberAccess['areas']> | null {
  const areas: Partial<Record<AccessArea, AccessLevel>> = {};
  for (const area of AREAS_BY_HAND) {
    const level = fieldOf(value, area);
    if (level === undefined) continue;
    const known = oneOf(LEVELS, level);
    if (known === null) return null;
    areas[area] = known;
  }
  return areas;
}

/** What a value says under the key, as `read` takes it: nothing when it says nothing, null when it cannot be read. */
function partOf<K extends string, T>(
  value: unknown,
  key: K,
  read: (part: unknown) => T | null,
): Partial<Record<K, T>> | null {
  const part = fieldOf(value, key);
  if (part === undefined) return {};
  const taken = read(part);
  if (taken === null) return null;
  const said: Partial<Record<K, T>> = {};
  said[key] = taken;
  return said;
}

/** The access changed by hand a value holds, when it is one. */
function accessOf(value: unknown): RoleAccess | null {
  if (typeof value !== 'object' || value === null) return null;
  const areas = partOf(value, 'areas', areasOf);
  const [projects, except] = [partOf(value, 'projects', projectsOf), partOf(value, 'except', exceptionsIn)];
  return areas === null || projects === null || except === null ? null : { ...areas, ...projects, ...except };
}

/** The rights a value holds, when every field is there with its type; the role is any the workspace has or had. */
export function rightsOf(value: unknown): TeamRights | null {
  const [role, state] = [textOf(value, 'role'), oneOf(STATES, fieldOf(value, 'state'))];
  const [access, given] = [accessOf(fieldOf(value, 'access')), givenTold(value)];
  if (role === null || state === null || access === null || given === null) return null;
  return { role, access, state, ...given };
}

/** The member a value holds, when every field is there with its type. */
export function memberOf(value: unknown): TeamMember | null {
  const [email, person, rights] = [fieldOf(value, 'email'), fieldOf(value, 'person'), rightsOf(value)];
  if (rights === null || typeof email !== 'string' || !isTextOrNull(person)) return null;
  return { email, person, ...rights };
}

/** An answer that lists everyone, with the server's reason when it refused. */
interface Listing {
  error?: string;
}

/** Everyone a reply lists, and the workspace's roles; rejects when it lists one of either that the page cannot read. */
async function teamIn(reply: Reply): Promise<TeamListed> {
  let listed: TeamListed = { members: [] };
  const isReadable = (answer: Partial<Listing>): answer is Listing => {
    const [members, roles] = [everyOf(fieldOf(answer, 'members'), memberOf), rolesTold(answer)];
    if (members === null || roles === null) return false;
    listed = { members, ...roles };
    return true;
  };
  await answered(reply, isReadable);
  return listed;
}

/** GET lists the members, PUT sets one's access. */
export function httpMembers(fetchFn: Fetch<'GET' | 'PUT'>): MembersStore {
  const asked = async (request: Parameters<typeof fetchFn>[1]): Promise<TeamListed> =>
    teamIn(await fetchFn('/api/members', request));
  return {
    list: () => asked(readRequest('GET')),
    save: (member, note) => asked(jsonRequest('PUT', { member, note })),
  };
}
