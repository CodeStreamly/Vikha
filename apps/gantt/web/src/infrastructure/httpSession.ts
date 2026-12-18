// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The local server's sessions (`GET /api/session`, `POST /api/sign-out`, `apps/gantt/server/src/interface/signIn.ts`)
 * as the page's SessionSource.
 *
 * @remarks
 * `GET /api/session` answers 200 with the person and the ways, or 401 with the ways alone: both are a session.
 */
import type { PageSession, SessionSource, SignedInPerson, WorkspaceRole } from '../application/session.ts';
import type { Fetch, Reply } from './serverAnswer.ts';

/** The status of a request from nobody signed in. */
const UNAUTHORIZED = 401;

/** The status of a sign-out done. */
const NO_CONTENT = 204;

/** A property of an object, or undefined. */
const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;

/** The ways, when the answer lists them as texts. */
function waysOf(body: unknown): readonly string[] | null {
  const ways = field(body, 'ways');
  if (!Array.isArray(ways)) return null;
  const listed: readonly unknown[] = ways;
  const texts = listed.filter((way): way is string => typeof way === 'string');
  return texts.length === listed.length ? texts : null;
}

/** The role, when the answer names one the page knows. */
function roleOf(person: unknown): WorkspaceRole | null {
  const role = field(person, 'role');
  return role === 'owner' || role === 'member' ? role : null;
}

/** The person, when the answer names them with a name, an email, a member id or null, and a role. */
function personOf(body: unknown): SignedInPerson | null {
  const person = field(body, 'person');
  const [name, email, member, role] = [
    field(person, 'name'),
    field(person, 'email'),
    field(person, 'member'),
    roleOf(person),
  ];
  if (typeof name !== 'string' || typeof email !== 'string' || role === null) return null;
  return typeof member === 'string' || member === null ? { name, email, member, role } : null;
}

/** The session the reply says; rejects with the status on any other answer, and on a body that is not JSON. */
async function sessionOf(reply: Reply): Promise<PageSession> {
  const body: unknown = await reply.json();
  const ways = waysOf(body);
  const person = reply.ok ? personOf(body) : null;
  if (ways === null || (reply.ok && person === null) || (!reply.ok && reply.status !== UNAUTHORIZED)) {
    throw new Error(`The session could not be read: HTTP ${String(reply.status)}`);
  }
  return { person, ways };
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
