// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine: on the first visit its one person types a name and is in, as its owner.
 *
 * @remarks
 * The server offers the way `name` only on a local host name (`localhost`, `*.local`...), whether Google sign-in is
 * set up or not; there the person may sign in with Google instead, when it is. A copy on the internet signs in only
 * (`mustSignIn`). No password: the machine the copy runs on is its lock.
 */
import type { ErrorReporter } from './ports.ts';
import type { PageSession, SessionSource } from './session.ts';

/** The way of entering by name, as the server lists it. */
const NAME_WAY = 'name';

/** Why a person entered is still nobody: over http a browser drops the sign-in's `Secure` cookies. */
const NOT_KEPT =
  'This browser did not keep your sign-in: it keeps one only over https://. Open this copy at its https:// address; ' +
  'on http://localhost or http://127.0.0.1 use a browser other than Safari.';

/** The server's entering (`/api/who`). */
export interface WhoSource {
  /** Enter under this name; rejects with an {@link EntryRefusedError} when the server refuses it, else on any failure. */
  enter(name: string): Promise<void>;
}

/** The name was refused by the server (empty, too long): its reason is for the person. */
export class EntryRefusedError extends Error {}

/** Whether the page asks for the name: the copy offers entering by name and does not know the person yet. */
export function mustSayWho(session: PageSession): boolean {
  return session.person === null && session.ways.includes(NAME_WAY);
}

/** The ways of signing in the copy offers besides the name, in the server's order. */
export function signInWays(session: PageSession): string[] {
  return session.ways.filter((way) => way !== NAME_WAY);
}

/** Whether the copy signs in: it offers a way besides the name, so its people and their access are the server's. */
export function signsIn(session: PageSession): boolean {
  return signInWays(session).length > 0;
}

/**
 * Whether the page is drawn with the members' access: when somebody signed in to a copy that has a sign-in, but the
 * owner who is not on the team.
 *
 * @remarks
 * GanttApp finds the viewer among the members by their place on the team and shows one it does not find a client's
 * view; without a list the workspace is its owner's alone. So an owner with no place there, as in every new workspace
 * before its tracker is connected, gets no list and sees all of it. On a copy with no sign-in whoever enters is the
 * owner.
 *
 * @knownIssue design - an owner off the team is offered no «Team and access»: GanttApp finds the person looking only
 * by their place on the team (#457)
 */
export function readsMembers(session: PageSession): boolean {
  const { person } = session;
  if (person === null || !signsIn(session)) return false;
  return person.role !== 'owner' || person.member !== null;
}

/** What entering needs: the server's entering, its session, where failures go. */
interface Entering {
  readonly who: WhoSource;
  readonly sessions: Pick<SessionSource, 'read'>;
  readonly reporter: ErrorReporter;
}

/**
 * Enter under this name: null once entered, else the reason to show.
 *
 * @remarks
 * The session is read after it, so a browser that dropped the sign-in is told why instead of the same list again.
 * A refusal says what to fix and is not reported; any other failure is, and the person is told it failed.
 */
export async function enterAs({ who, sessions, reporter }: Entering, name: string): Promise<string | null> {
  try {
    await who.enter(name);
    return (await sessions.read()).person === null ? NOT_KEPT : null;
  } catch (error: unknown) {
    if (error instanceof EntryRefusedError) return error.message;
    reporter.report(error, { action: 'enter' });
    return 'Entering failed; try again';
  }
}
