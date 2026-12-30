// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine: on the first visit its one person types a name, and makes the workspace they own
 * (`arriving.ts`).
 *
 * @remarks
 * The server offers the way `name` only on a local host name (`localhost`, `*.local`...), whether Google sign-in is
 * set up or not; there the person may sign in with Google instead, when it is. A copy on the internet signs in only
 * (`mustSignIn`). No password: the machine the copy runs on is its lock.
 */
import { gives, workspaceMember, type Role } from '@vikha/domain';
import type { ErrorReporter } from './ports.ts';
import { reportedWhen } from './reporting.ts';
import type { PageSession, SessionSource, SignedInPerson } from './session.ts';

/** The way of entering by name, as the server lists it. */
const NAME_WAY = 'name';

/** Why a person entered is still nobody: over http a browser drops the sign-in's `Secure` cookies. */
const NOT_KEPT =
  'This browser did not keep your sign-in: it keeps one only over https://. Open this copy at its https:// address; ' +
  'on http://localhost or http://127.0.0.1 use a browser other than Safari.';

/** The server's entering (`/api/who`). */
export interface WhoSource {
  /** Enter under this name; rejects with an {@link EntryRefusedError} when the server refuses it, else as it failed. */
  enter(name: string, signal: AbortSignal): Promise<void>;
}

/** The name was refused (empty, too long), or the browser kept no sign-in: the reason is for the person. */
export class EntryRefusedError extends Error {}

/** Whether the page asks for the name: the copy offers entering by name and does not know the person yet. */
export function mustSayWho(session: PageSession): boolean {
  return session.person === null && session.ways.includes(NAME_WAY);
}

/** The ways of signing in the copy offers besides the name, in the server's order. */
export function signInWays({ ways }: Pick<PageSession, 'ways'>): string[] {
  return ways.filter((way) => way !== NAME_WAY);
}

/** Whether the copy signs in: it offers a way besides the name, so its people and their access are the server's. */
export function signsIn(session: PageSession): boolean {
  return signInWays(session).length > 0;
}

/** The kinds of data any of which opens the list of who is in the workspace, past one's own record. */
const LISTING = ['people', 'roles', 'settings'] as const;

/** Whether a role of this person's opens the list of who is in the workspace. */
function seesTeam({ rights, roles = [] }: Pick<SignedInPerson, 'rights' | 'roles'>): boolean {
  if (rights?.state !== 'active') return false;
  const { role, access, given } = rights;
  const on = given?.roles.flatMap(({ projects }) => (projects === 'all' ? [] : projects)) ?? access.projects ?? [];
  const kept = roles.map(({ id, name, can, client }): Role => ({
    id,
    name: name ?? null,
    can,
    ...(client === true ? { client } : {}),
  }));
  const space = { roles: kept, projects: on === 'all' ? [] : on.map((id) => ({ id, people: [] })), people: [] };
  const member = workspaceMember({ email: '', person: null, role, access });
  return LISTING.some((kind) => gives(space, member, { kind, act: 'see' }).some(({ whose }) => whose !== 'own'));
}

/**
 * Whether the page asks for the workspace's members: when whoever signed in may see the people, the roles or the
 * settings, on a copy that has a sign-in (one without has no members to list).
 */
export function readsMembers(session: PageSession): boolean {
  return signsIn(session) && session.person !== null && seesTeam(session.person);
}

/** What entering needs: the server's entering, its session, where failures go. */
interface Entering {
  readonly who: WhoSource;
  readonly sessions: Pick<SessionSource, 'read'>;
  readonly reporter: ErrorReporter;
}

/** Enters under a name, rejecting with why they are not in; `signal` is aborted once the person tried again. */
export type Enter = (name: string, how: { readonly signal: AbortSignal }) => Promise<void>;

/**
 * Enter under a name.
 *
 * @remarks
 * The session is read after it, so a browser that dropped the sign-in is told why instead of the same list again.
 *
 * @throws An {@link EntryRefusedError} saying what to fix, not reported; any other failure as it was thrown, reported
 * unless the person took the try back.
 */
export function enteringBy({ who, sessions, reporter }: Entering): Enter {
  return async (name, { signal }) => {
    const isExpected = (error: unknown): boolean => signal.aborted || error instanceof EntryRefusedError;
    await reportedWhen(reporter, { isExpected, action: 'enter' }, async () => {
      await who.enter(name, signal);
      const { person, waiting } = await sessions.read();
      if (person === null && waiting === undefined) throw new EntryRefusedError(NOT_KEPT);
    });
  };
}
