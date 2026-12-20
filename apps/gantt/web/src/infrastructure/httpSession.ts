// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's sessions (`GET /api/session`, `POST /api/sign-out`, `apps/gantt/server/src/interface/signIn.ts`)
 * as the page's SessionSource.
 *
 * @remarks
 * `GET /api/session` answers 200 with the person and the ways, or 401 with the ways alone: both are a session. A copy
 * on its own machine adds `names`, the names entered in it, the first entered first; a missing field is none.
 */
import type { PageSession, SessionSource, SignedInPerson, WorkspaceRole } from '../application/session.ts';
import { fieldOf } from './serverAnswer.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The status of a request from nobody signed in. */
const UNAUTHORIZED = 401;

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

/** Whether a value is text or null, as a member id and a photo are. */
const isTextOrNull = (value: unknown): value is string | null => typeof value === 'string' || value === null;

/** The person, when the answer names them with a name, an email, a member id or null, a role, and a photo or null. */
function personOf(body: unknown): SignedInPerson | null {
  const person = fieldOf(body, 'person');
  const [name, email, member, role, picture] = [
    fieldOf(person, 'name'),
    fieldOf(person, 'email'),
    fieldOf(person, 'member'),
    roleOf(person),
    fieldOf(person, 'picture'),
  ];
  if (typeof name !== 'string' || typeof email !== 'string' || role === null) return null;
  return isTextOrNull(member) && isTextOrNull(picture) ? { name, email, member, role, picture } : null;
}

/** The session the reply says; rejects with the status on any other answer, and on a body that is not JSON. */
async function sessionOf(reply: Reply): Promise<PageSession> {
  const body: unknown = await reply.json();
  const [ways, names] = [textsOf(body, 'ways'), namesOf(body)];
  const person = reply.ok ? personOf(body) : null;
  if (
    ways === null ||
    names === null ||
    (reply.ok && person === null) ||
    (!reply.ok && reply.status !== UNAUTHORIZED)
  ) {
    throw new Error(`The session could not be read: HTTP ${String(reply.status)}`);
  }
  return { person, ways, names };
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
