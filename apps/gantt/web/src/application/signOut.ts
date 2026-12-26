// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing out of the copy, and where the page goes then: to the list of the workspaces of whoever else is signed in in
 * the browser, or to the sign-in, which says who is out.
 *
 * @remarks
 * The sessions of a browser are several: ending one leaves the others in, and at a workspace's own address the next of
 * them may be nobody there. So the list is opened at the copy's own address, where each account has its own.
 */
import { reportedWhen } from './reporting.ts';
import type { ErrorReporter } from './ports.ts';
import { readSession, type OwnSession, type PageSession, type SessionSource } from './session.ts';
import { PICK_PAGE } from './signInPage.ts';
import type { WorkspaceRow } from './workspaces.ts';

/** How the person asked: the signal is aborted once they try again. */
interface Asked {
  readonly signal: AbortSignal;
}

/** What signing out goes through. */
interface LeavingPorts {
  readonly sessions: SessionSource;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
  /** Load the page again onto the sign-in, which says that `who` is out; null: nothing to call them by. */
  readonly toSignIn: (who: string | null) => void;
}

/** Whether anybody else is signed in in this browser. */
function isAnyoneIn({ person, outsider, waiting }: PageSession): boolean {
  return person !== null || outsider !== undefined || waiting !== undefined;
}

/** Whether this session is still the person's. */
function isTheirs({ person }: PageSession, { person: left }: OwnSession): boolean {
  return person?.email === left.email && person.name === left.name;
}

/** What the person has left: their account, else the workspace open, entered by a name; null when neither is known. */
function leftOf({ person }: OwnSession, rows: readonly WorkspaceRow[] | null): string | null {
  return person.email ?? rows?.find((row) => row.current)?.name ?? null;
}

/** The way out of the page's session. */
export class SignOut {
  readonly #ports: LeavingPorts;
  readonly #session: OwnSession;
  readonly #rows: () => readonly WorkspaceRow[] | null;
  #wasAsked = false;

  /** Out of this session, the browser's workspaces as the page shows them; null when they were not read. */
  constructor(ports: LeavingPorts, session: OwnSession, rows: () => readonly WorkspaceRow[] | null) {
    this.#ports = ports;
    this.#session = session;
    this.#rows = rows;
  }

  /**
   * End the session and lead on; one taken back meanwhile leads nowhere.
   *
   * @throws the error as it was thrown: the server's refusal, or the browser's own when no answer came. It is reported,
   * unless the person took the try back.
   * @invariant Asked again, it ends no session but the person's: the one before may have ended it unheard, and the
   * server would end the next account's.
   */
  async leave({ signal }: Asked): Promise<void> {
    const { sessions, reporter } = this.#ports;
    const isAgain = this.#wasAsked;
    this.#wasAsked = true;
    const isTakenBack = (): boolean => signal.aborted;
    await reportedWhen(reporter, { isExpected: isTakenBack, action: 'sign out' }, async () => {
      if (!isAgain || isTheirs(await sessions.read(), this.#session)) await sessions.signOut(signal);
    });
    if (!isTakenBack()) await this.#leadOn(isTakenBack);
  }

  /** Go where whoever is left in the browser goes on, or onto the sign-in. */
  async #leadOn(isTakenBack: () => boolean): Promise<void> {
    const { sessions, reporter, go, toSignIn } = this.#ports;
    const left = await readSession(sessions, reporter);
    if (isTakenBack()) return;
    if (isAnyoneIn(left)) go(`${this.#session.copyAddress ?? ''}${PICK_PAGE}`);
    else toSignIn(leftOf(this.#session, this.#rows()));
  }
}
