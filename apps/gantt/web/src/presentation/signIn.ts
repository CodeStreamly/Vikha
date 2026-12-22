// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-in screen: the design system's SignIn, its ways sent to the server's start of each.
 *
 * @remarks
 * A way is the server's word for how a copy signs in (`/auth/start/<way>`); each of SignIn's buttons starts its
 * way there. The start names the page the person is on, unless it is the copy's own start, and the sign-in ends on it.
 * One that failed comes back there with `signIn=<reason>` in the query: the reason is shown once and taken out of the
 * address, so a reload does not show it again.
 */
import type { ReactElement } from 'react';
import type { SignInProps, SignInWay } from '../../../design-system/index.d.ts';
import { renderWithLanguage, type PageHost } from './viewersLook.ts';

/** The part of the window the sign-in screen mounts into: `#root`, the viewer's look, React and SignIn. */
type SignInHost = PageHost<{ readonly SignIn: (props: SignInProps) => ReactElement }>;

/** The page's path and query. */
type PageAddress = Pick<Location, 'pathname' | 'search'>;

/** The address's parts a sign-in screen reads and cleans. */
export interface Address {
  readonly location: PageAddress & { assign(url: string): void };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
}

/** The copy's start, where a sign-in ends unless it names another page. */
const START = '/';

/** The page of the copy the person is on, without the reason a sign-in came back with. */
export function pageOf({ pathname, search }: PageAddress): string {
  const query = new URLSearchParams(search);
  query.delete('signIn');
  return query.size === 0 ? pathname : `${pathname}?${query.toString()}`;
}

/** The server's address that starts signing in this way, to end on this page. */
export function startOf(way: string, page = START): string {
  const start = `/auth/start/${encodeURIComponent(way)}`;
  return page === START ? start : `${start}?page=${encodeURIComponent(page)}`;
}

/** The reason a sign-in came back with, taken out of the address; null when it came back with none. */
export function takeRefusal(address: Address): string | null {
  const reason = new URLSearchParams(address.location.search).get('signIn');
  if (reason !== null) address.history.replaceState(null, '', pageOf(address.location));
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
 * A refused entry rejects, and SignIn shows the reason under the name. A copy offers no other way: no password and no
 * code by e-mail.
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

/** SignIn's props: the Google way, started as `start` does, and the reason the last sign-in failed. */
function signInProps(refusal: string | null, start: WayActions['start']): SignInProps {
  return { ways: waysOf(['google'], { start, enter: null }), error: refusal };
}

/** Mount the sign-in screen into `#root`, in the viewer's language and theme, with its language switch. */
export function mountSignIn(window: SignInHost & Address): void {
  const host = window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const props = signInProps(takeRefusal(window), (way) => {
    window.location.assign(startOf(way, pageOf(window.location)));
  });
  renderWithLanguage(window, window.ReactDOM.createRoot(host), (choice) =>
    window.React.createElement(window.Vikha.SignIn, { ...props, ...choice }),
  );
}
