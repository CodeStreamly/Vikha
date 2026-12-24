// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's sessions (`GET /api/session`, `POST /api/sign-out`, `apps/gantt/server/src/interface/signIn.ts`)
 * as the page's SessionSource.
 *
 * @remarks
 * `GET /api/session` answers 200 with the person and the ways, or 401 with the ways alone: both are a session. A copy
 * with no workspace yet adds `empty: true`; one on its own machine `names`, the names entered in it, the first entered
 * first; a missing field is none. At an address no workspace has it answers 404 with `reason: "no-workspace"` and
 * `home`, the copy's own address; to a person not in the workspace at the address, 403 with `reason: "not-a-member"`,
 * the ways and `email`, their account's.
 */
import type { Outsider, PageSession, SessionSource, SignedInPerson, WorkspaceRole } from '../application/session.ts';
import { rightsOf } from './httpMembers.ts';
import { fieldOf, isTextOrNull } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The status of a request from nobody signed in. */
const UNAUTHORIZED = 401;

/** The status to a person not in the workspace at the address. */
const FORBIDDEN = 403;

/** The status at an address no workspace has. */
const NOT_FOUND = 404;

/** The status of a sign-out done. */
const NO_CONTENT = 204;

/** The answer's field of this name, when it lists texts. */
function textsOf(body: unknown, field: string): readonly string[] | null {
  const value = fieldOf(body, field);
  if (!Array.isArray(value)) return null;
  const listed: readonly unknown[] = value;
  const texts = listed.filter((text): text is string => typeof text === 'string');
  return texts.length === listed.length ? texts : null;
}

/** The names a copy on its own machine keeps: none when the answer has no such field, null when it is no list of texts. */
function namesOf(body: unknown): readonly string[] | null {
  return fieldOf(body, 'names') === undefined ? [] : textsOf(body, 'names');
}

/** The role, when the answer names one the page knows. */
function roleOf(person: unknown): WorkspaceRole | null {
  const role = fieldOf(person, 'role');
  return role === 'owner' || role === 'member' ? role : null;
}

/**
 * The person, when the answer names them with a name, an email or null, a member id or null, a role, and a photo or null.
 *
 * @remarks
 * Rights the page cannot read are none, so it offers nothing the server may refuse.
 */
function personOf(body: unknown): SignedInPerson | null {
  const person = fieldOf(body, 'person');
  const rights = rightsOf(fieldOf(person, 'rights'));
  const [name, email, member, role, picture] = [
    fieldOf(person, 'name'),
    fieldOf(person, 'email'),
    fieldOf(person, 'member'),
    roleOf(person),
    fieldOf(person, 'picture'),
  ];
  if (typeof name !== 'string' || !isTextOrNull(email) || role === null) return null;
  return isTextOrNull(member) && isTextOrNull(picture) ? { name, email, member, role, picture, rights } : null;
}

/** The copy's own address, when the answer says no workspace has the one asked at; else null. */
function homeOf(reply: Reply, body: unknown): string | null {
  const home = fieldOf(body, 'home');
  const isNowhere = reply.status === NOT_FOUND && fieldOf(body, 'reason') === 'no-workspace';
  return isNowhere && typeof home === 'string' ? home : null;
}

/** Who the answer refuses as not in the workspace at the address, and why; null when it refuses nobody so. */
function outsiderOf(reply: Reply, body: unknown): Outsider | null {
  const [why, email] = [fieldOf(body, 'error'), fieldOf(body, 'email')];
  if (reply.status !== FORBIDDEN || fieldOf(body, 'reason') !== 'not-a-member' || typeof why !== 'string') return null;
  return { email: typeof email === 'string' ? email : null, why };
}

/** What the answer adds to the person and the ways: that the copy is empty, or that who asks is not in the workspace. */
function asideOf(body: unknown, outsider: Outsider | null): Pick<PageSession, 'isEmpty' | 'outsider'> {
  if (outsider !== null) return { outsider };
  return fieldOf(body, 'empty') === true ? { isEmpty: true } : {};
}

/**
 * The person and the ways an answer names.
 *
 * @throws Error with the status, on any answer that names none.
 */
function enteredOf(reply: Reply, body: unknown): PageSession {
  const [ways, names] = [textsOf(body, 'ways'), namesOf(body)];
  const person = reply.ok ? personOf(body) : null;
  const outsider = outsiderOf(reply, body);
  const isNobody = reply.status === UNAUTHORIZED || outsider !== null;
  const isKnown = reply.ok ? person !== null : isNobody;
  if (!isKnown || ways === null || names === null) {
    throw new Error(`The session could not be read: HTTP ${String(reply.status)}`);
  }
  return { person, ways, names, ...asideOf(body, outsider) };
}

/** The session the reply says; rejects with the status on any other answer, and on a body that is not JSON. */
async function sessionOf(reply: Reply): Promise<PageSession> {
  const body: unknown = await reply.json();
  const home = homeOf(reply, body);
  return home === null ? enteredOf(reply, body) : { person: null, ways: [], names: [], home };
}

/** GET /api/session reads the session, POST /api/sign-out ends it. */
export function httpSession(fetchFn: Fetch<'GET' | 'POST'>): SessionSource {
  return {
    read: async () => sessionOf(await fetchFn('/api/session', { method: 'GET', headers: {} })),
    signOut: async () => {
      const reply = await fetchFn('/api/sign-out', { method: 'POST', headers: {} });
      if (reply.status !== NO_CONTENT) throw new Error(`Signing out failed: HTTP ${String(reply.status)}`);
    },
  };
}
