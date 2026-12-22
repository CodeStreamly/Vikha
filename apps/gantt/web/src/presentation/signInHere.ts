// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Signing in on a page of its own (the workspace's delete), without leaving it: the same screens the copy's start
 * shows, whose every way in ends on this page.
 */
import type { PageSession } from '../application/session.ts';
import { mustSayWho, signInWays } from '../application/who.ts';
import { mountSignIn, pageOf, startOf } from './signIn.ts';
import { mountWho } from './who.ts';

/** The window the screens mount into, whose page loads again once a name entered. */
type SignInHereHost = Parameters<typeof mountSignIn>[0] &
  Parameters<typeof mountWho>[0] & { readonly location: { reload(): void } };

/**
 * Show the ways into the copy the session offers: a name on the copy's own machine, else the account's sign-in.
 *
 * @remarks
 * `enter` enters under a name: null once entered, which loads this page again, else the reason to show.
 */
export function mountSignInHere(
  window: SignInHereHost,
  session: PageSession,
  enter: (name: string) => Promise<string | null>,
): void {
  if (!mustSayWho(session)) {
    mountSignIn(window);
    return;
  }
  mountWho(window, {
    enter,
    entered: () => {
      window.location.reload();
    },
    ways: signInWays(session),
    names: session.names,
    start: (way) => {
      window.location.assign(startOf(way, pageOf(window.location)));
    },
  });
}
