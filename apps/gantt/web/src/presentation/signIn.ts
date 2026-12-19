// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in screen: the design system's SignIn, its ways sent to the server's start of each.
 *
 * @remarks
 * A way is the server's word for how a copy signs in (`/auth/start/<way>`); each of SignIn's buttons starts its
 * way there. A sign-in that failed comes back to
 * `/?signIn=<reason>`: the reason is shown once and taken out of the address, so a reload does not show it again.
 */
import type { ReactElement } from 'react';
import type { SignInProps, SignInWay } from '../../../design-system/index.d.ts';
import type { Host } from './ganttPage.ts';

/** The address's parts the screen reads and cleans. */
export interface Address {
  readonly location: { readonly search: string; assign(url: string): void };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
}

/** The server's address that starts signing in this way. */
export const startOf = (way: string): string => `/auth/start/${encodeURIComponent(way)}`;

/** The reason a sign-in came back with, taken out of the address; null when it came back with none. */
function takeRefusal(address: Address): string | null {
  const reason = new URLSearchParams(address.location.search).get('signIn');
  if (reason !== null) address.history.replaceState(null, '', '/');
  return reason;
}

/** What SignIn's ways do: start a way at the server; enter by name, null when the copy offers no entry by name. */
interface WayActions {
  readonly start: (way: string) => void;
  readonly enter: ((name: string) => Promise<void>) | null;
}

/**
 * SignIn's ways for what the copy offers: the name when it can be entered by name, then Google when offered.
 *
 * @remarks
 * A refused entry rejects, and SignIn shows the reason under the name.
 *
 * @knownIssue design - the e-mail code way is not passed yet, though the design draws it (#264)
 */
export function waysOf(offered: readonly string[], actions: WayActions): SignInWay[] {
  const { start, enter } = actions;
  const byName: SignInWay[] = enter === null ? [] : [{ id: 'name', onEnter: (who) => enter(who.name) }];
  const google: SignInWay[] = offered.includes('google')
    ? [
        {
          id: 'google',
          onStart: () => {
            start('google');
          },
        },
      ]
    : [];
  return [...byName, ...google];
}

/** SignIn's props: the Google way sent to its start at the server, and the reason the last sign-in failed. */
function signInProps(refusal: string | null, go: (url: string) => void): SignInProps {
  const start = (way: string): void => {
    go(startOf(way));
  };
  return { ways: waysOf(['google'], { start, enter: null }), error: refusal };
}

/** Mount the sign-in screen into `#root`. */
export function mountSignIn(window: Host & Address): void {
  const { React, ReactDOM, Vikha } = window;
  const host = window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const props = signInProps(takeRefusal(window), (url) => {
    window.location.assign(url);
  });
  const screen: ReactElement = React.createElement(Vikha.SignIn, props);
  ReactDOM.createRoot(host).render(screen);
}
