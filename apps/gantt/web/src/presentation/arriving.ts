// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a person who opens the copy's page arrives: at an address no workspace has, the page that says so; an
 * invitation at its own address; at the start, entering by name on the copy's own machine, the account's sign-in on the
 * internet; once they are in, the steps of making a workspace and the first visit to one joined, each at its address, or
 * the copy itself.
 *
 * @remarks
 * A sign-in started from the workspace switcher and refused comes back to a person who is still in. The sign-in screens
 * show its reason; the copy has no part that can, so there the reason only leaves the address.
 *
 * @knownIssue design - a sign-in refused after the workspace switcher is not told to the person (#453)
 */
import { mustSignIn, type PageSession, type SignedInPerson } from '../application/session.ts';
import { mustSayWho } from '../application/who.ts';
import { isFirstVisit } from './firstVisit.ts';
import { INVITE_PAGE } from './invitation.ts';
import { takeRefusal, type Address } from './signIn.ts';
import { isMakingWorkspace } from './workspaceSteps.ts';

/** The screens of the copy's page, each mounted for the session. */
interface Screens<W> {
  /** No workspace has this address; `home` is the copy's own. */
  readonly nowhere: (window: W, home: string) => void;
  readonly sayWho: (session: PageSession) => void;
  readonly signIn: (window: W, session: PageSession) => void;
  readonly invite: (session: PageSession) => void;
  readonly make: (person: SignedInPerson) => void;
  /** Who just joined says how their teammates see them; then the copy opens. */
  readonly join: (person: SignedInPerson) => void;
  readonly open: (session: PageSession) => void;
}

/** The page the address asks for in place of the copy, for a person who is in; null when it asks for none. */
function asideOf<W>(search: string, { make, join }: Screens<W>): ((person: SignedInPerson) => void) | null {
  if (isMakingWorkspace(search)) return make;
  return isFirstVisit(search) ? join : null;
}

/** Show the screen this session arrives at; the copy opens at an address without a refused sign-in's reason. */
export function arrive<W extends Address>(window: W, session: PageSession, screens: Screens<W>): void {
  const aside = asideOf(window.location.search, screens);
  if (session.home !== undefined) screens.nowhere(window, session.home);
  else if (window.location.pathname === INVITE_PAGE) screens.invite(session);
  else if (mustSayWho(session)) screens.sayWho(session);
  else if (mustSignIn(session)) screens.signIn(window, session);
  else if (session.person !== null && aside !== null) aside(session.person);
  else {
    takeRefusal(window);
    screens.open(session);
  }
}
