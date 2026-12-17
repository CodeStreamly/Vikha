// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in screen: the design system's SignIn, its buttons sent to the server's start of each way.
 *
 * @remarks
 * A way is the server's word for how a copy signs in (`/auth/start/<way>`); each of SignIn's buttons starts its
 * way there. A sign-in that failed comes back to
 * `/?signIn=<reason>`: the reason is shown once and taken out of the address, so a reload does not show it again.
 */
import type { ReactElement } from 'react';
import type { SignInProps } from '../../../design-system/index.d.ts';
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

/**
 * SignIn's props: its button sent to the start of its way, and the reason the last sign-in failed.
 *
 * @knownIssue design - SignIn draws only the Google button; another way the server offers needs its button from the designer first, project/dialogs/ask-2026-12-17-sign-in-ways.json
 */
function signInProps(refusal: string | null, go: (url: string) => void): SignInProps {
  return {
    onGoogle: () => {
      go(startOf('google'));
    },
    error: refusal,
  };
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
