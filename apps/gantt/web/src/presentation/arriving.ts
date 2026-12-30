// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where a person who opens the copy's page arrives: at an address no workspace has, the page that says so; an
 * invitation at its own address; the steps of their first workspace, or their invitations, when they are in none; at the start,
 * entering by name on the copy's own machine, the account's sign-in on the internet; once they are in, the list of
 * their workspaces, the steps of making one and the first visit to one joined, each at its address, or the copy itself.
 *
 * @remarks
 * On the copy's own machine its own address shows none of this once it holds a workspace: the page goes on, as it was
 * asked for, to the workspace the server leads it to (#766), but for an invitation and the first visit to one joined.
 *
 * Whoever makes no workspace here, not being the copy's owner on a server, gets the copy in place of the steps.
 *
 * A sign-in started from the workspace switcher and refused comes back to a person who is still in: the copy opens and
 * says the reason once, as the sign-in screens do.
 */
import { ledTo, type PageAt } from '../application/ownAddress.ts';
import {
  makesWorkspaces,
  mustSignIn,
  type OwnSession,
  type PageSession,
  type SignedInPerson,
  type WaitingSession,
} from '../application/session.ts';
import type { SignInRefusal } from '../application/signInPage.ts';
import { mustSayWho } from '../application/who.ts';
import { isFirstVisit } from './firstVisit.ts';
import { INVITE_PAGE } from './invitation.ts';
import { isPicking } from './pick.ts';
import { START, takeRefusal, type Address } from './signIn.ts';
import { isMakingWorkspace } from './workspaceSteps.ts';

/** The window a person arrives in: its address, with the host name it is at. */
type Arriving = Address & { readonly location: PageAt };

/** The screens of the copy's page, each mounted for the session. */
interface Screens<W> {
  /** No workspace has this address; `home` is the copy's own. */
  readonly nowhere: (window: W, home: string) => void;
  /** The page goes on to this address, which takes its place in the browser's history. */
  readonly lead: (url: string) => void;
  readonly sayWho: (session: PageSession) => void;
  readonly signIn: (window: W, session: PageSession) => void;
  readonly invite: (session: PageSession) => void;
  readonly make: (session: OwnSession) => void;
  /** Who just joined says how their teammates see them; then the copy opens. */
  readonly join: (person: SignedInPerson) => void;
  /** The list of the person's workspaces, to pick one. */
  readonly pick: (session: OwnSession) => void;
  /** Somebody in no workspace: the steps of making theirs, or the list of the invitations that wait for them. */
  readonly wait: (session: WaitingSession) => void;
  /** The copy itself, saying why the sign-in that ended here was refused; null when none was. */
  readonly open: (session: PageSession, refusal: SignInRefusal | null) => void;
}

/** The copy opened at its start in place of the page asked for, saying why a sign-in that ended there was refused. */
function openStart<W extends Address>(window: W, session: PageSession, screens: Screens<W>): void {
  const refusal = takeRefusal(window);
  window.history.replaceState(null, '', START);
  screens.open(session, refusal);
}

/**
 * The page the address asks for in place of the copy; null when it asks for none, or nobody is in.
 *
 * @remarks
 * The steps of making a workspace are only for whoever makes one here; anybody else gets the start.
 */
function asideOf<W extends Address>(window: W, session: PageSession, screens: Screens<W>): (() => void) | null {
  const [{ person }, { search }] = [session, window.location];
  if (person === null) return null;
  if (isMakingWorkspace(search)) {
    return () => {
      if (makesWorkspaces(session)) screens.make({ ...session, person });
      else openStart(window, session, screens);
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

/** Where the page goes on to from the copy's own address; null where it stays. */
function onwardOf({ location }: Arriving, { lead }: PageSession): string | null {
  return lead === undefined || isFirstVisit(location.search) ? null : ledTo({ url: lead }, location);
}

/** Show the screen this session arrives at; the copy opens at an address without a refused sign-in's reason. */
export function arrive<W extends Arriving>(window: W, session: PageSession, screens: Screens<W>): void {
  const [aside, onward, { waiting }] = [asideOf(window, session, screens), onwardOf(window, session), session];
  if (session.home !== undefined) screens.nowhere(window, session.home);
  else if (window.location.pathname === INVITE_PAGE) screens.invite(session);
  else if (onward !== null) screens.lead(onward);
  else if (waiting !== undefined) screens.wait({ ...session, waiting });
  else if (mustSayWho(session)) screens.sayWho(session);
  else if (mustSignIn(session)) screens.signIn(window, session);
  else if (aside !== null) aside();
  else screens.open(session, takeRefusal(window));
}
