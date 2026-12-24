// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a person who opens the copy's page arrives: at an address no workspace has, the page that says so; an
 * invitation at its own address; the list of their invitations when their account is in no workspace; at the start,
 * entering by name on the copy's own machine, the account's sign-in on the internet; once they are in, the list of
 * their workspaces, the steps of making one and the first visit to one joined, each at its address, or the copy itself.
 *
 * @remarks
 * A sign-in started from the workspace switcher and refused comes back to a person who is still in: the copy opens and
 * says the reason once, as the sign-in screens do.
 */
import {
  mustSignIn,
  type OwnSession,
  type PageSession,
  type SignedInPerson,
  type WaitingSession,
} from '../application/session.ts';
import { mustSayWho } from '../application/who.ts';
import { isFirstVisit } from './firstVisit.ts';
import { INVITE_PAGE } from './invitation.ts';
import { isPicking } from './pick.ts';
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
  /** The list of the person's workspaces, to pick one. */
  readonly pick: (session: OwnSession) => void;
  /** The list of an account in no workspace: the invitations that wait for it. */
  readonly wait: (session: WaitingSession) => void;
  /** The copy itself, saying why the sign-in that ended here was refused; null when none was. */
  readonly open: (session: PageSession, refusal: string | null) => void;
}

/** The page the address asks for in place of the copy; null when it asks for none, or nobody is in. */
function asideOf<W>(session: PageSession, search: string, screens: Screens<W>): (() => void) | null {
  const { person } = session;
  if (person === null) return null;
  if (isMakingWorkspace(search)) {
    return () => {
      screens.make(person);
    };
  }
  if (isFirstVisit(search)) {
    return () => {
      screens.join(person);
    };
  }
  if (!isPicking(search)) return null;
  return () => {
    screens.pick({ ...session, person });
  };
}

/** Show the screen this session arrives at; the copy opens at an address without a refused sign-in's reason. */
export function arrive<W extends Address>(window: W, session: PageSession, screens: Screens<W>): void {
  const [aside, { waiting }] = [asideOf(session, window.location.search, screens), session];
  if (session.home !== undefined) screens.nowhere(window, session.home);
  else if (window.location.pathname === INVITE_PAGE) screens.invite(session);
  else if (waiting !== undefined) screens.wait({ ...session, waiting });
  else if (mustSayWho(session)) screens.sayWho(session);
  else if (mustSignIn(session)) screens.signIn(window, session);
  else if (aside !== null) aside();
  else screens.open(session, takeRefusal(window));
}
