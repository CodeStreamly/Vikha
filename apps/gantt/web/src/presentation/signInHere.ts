// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in on a page of its own (the workspace's delete, the consent window), without leaving it: the same screens the
 * copy's start shows, whose every way in ends on this page, or on the address that stands for it.
 */
import type { PageSession } from '../application/session.ts';
import { pageOf } from '../application/signInPage.ts';
import { mustSayWho, signInWays, type Enter } from '../application/who.ts';
import { mountSignIn, startOf } from './signIn.ts';
import { mountWho } from './who.ts';

/** The window the screens mount into, whose page loads again once a name entered. */
type SignInHereHost = Parameters<typeof mountSignIn>[0] &
  Parameters<typeof mountWho>[0] & { readonly location: { reload(): void } };

/** How a name is entered, and the page an account's sign-in ends on when it is not the one the person is on. */
interface Entry {
  readonly enter: Enter;
  readonly page?: string;
  /** Who has just signed out here; nothing when nobody has. */
  readonly signedOut?: string | null;
}

/**
 * Show the ways into the copy the session offers: a name on the copy's own machine, else the account's sign-in.
 *
 * @remarks
 * A name entered loads this page again; an account's sign-in ends on `page`.
 */
export function mountSignInHere(
  window: SignInHereHost,
  session: PageSession,
  { enter, page, signedOut = null }: Entry,
): void {
  if (!mustSayWho(session)) {
    mountSignIn(window, { ...session, signedOut, ...(page !== undefined && { page }) });
    return;
  }
  mountWho(window, {
    enter,
    entered: () => {
      window.location.reload();
    },
    ways: signInWays(session),
    names: session.names,
    isEmpty: session.isEmpty ?? false,
    refusal: session.outsider === undefined ? null : { kind: 'not-a-member', message: session.outsider.why },
    signedOut,
    start: (way) => {
      window.location.assign(startOf(way, page ?? pageOf(window.location)));
    },
  });
}
