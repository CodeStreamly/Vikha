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
import type { PageSession } from './session.ts';

/** The way of entering by name, as the server lists it. */
const NAME_WAY = 'name';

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
 * Enter under this name: null once entered, else the reason to show.
 *
 * @remarks
 * A refusal says what to fix and is not reported; any other failure is, and the person is told it failed.
 */
export async function enterAs(source: WhoSource, reporter: ErrorReporter, name: string): Promise<string | null> {
  try {
    await source.enter(name);
    return null;
  } catch (error: unknown) {
    if (error instanceof EntryRefusedError) return error.message;
    reporter.report(error, { action: 'enter' });
    return 'Entering failed; try again';
  }
}
