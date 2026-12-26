// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The person who entered, put together from what the page read of them: their way out, their match, their workspaces. */
import type { EnteredWorkspaces } from '../application/enteredWorkspaces.ts';
import type { MatchOffer } from '../application/match.ts';
import type { PageSession } from '../application/session.ts';
import { SignOut } from '../application/signOut.ts';
import { matchProps } from './match.ts';
import type { SignedInHere } from './signedIn.ts';
import { switcherOf } from './switcher.ts';

/** What the page shows of the person who entered: who they are in the tracker, their workspaces, a sign-in refused. */
export interface Entered extends Pick<SignedInHere, 'refusal'> {
  readonly offer: MatchOffer | null;
  readonly workspaces: EnteredWorkspaces;
}

/** What their acts go through: the host they are at, keeping a match, signing out, the switcher's own. */
interface Wiring extends Pick<SignedInHere, 'place'> {
  readonly keepMatch: Parameters<typeof matchProps>[1];
  readonly leaving: ConstructorParameters<typeof SignOut>[0];
  readonly switcher: Omit<Parameters<typeof switcherOf>[1], 'session'>;
}

/** The person who entered, as the page shows them; null when nobody did. */
export function signedInHere(session: PageSession, entered: Entered, wiring: Wiring): SignedInHere | null {
  const { person } = session;
  if (person === null) return null;
  const rows = (): ReturnType<EnteredWorkspaces['rows']> => entered.workspaces.rows();
  const out = new SignOut(wiring.leaving, { ...session, person }, rows);
  return {
    ...person,
    place: wiring.place,
    onSignOut: (how) => out.leave(how),
    tracker: matchProps(entered.offer, wiring.keepMatch),
    switcher: switcherOf(rows, { ...wiring.switcher, session }),
    refusal: entered.refusal,
  };
}
