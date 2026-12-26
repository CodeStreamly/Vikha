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
import type { PressHow, SignInProps, SignInWay } from '../../../design-system/index.d.ts';
import type { PageSession } from '../application/session.ts';
import { pageOf, type PageAddress } from '../application/signInPage.ts';
import { signedOutProps } from './signedOut.ts';
import { pageRoot, renderWithLanguage, type PageHost, type PageRoot } from './viewersLook.ts';

/** Draws SignIn with these props in the page's `#root`, in place of what it showed. */
type DrawSignIn = (props: SignInProps) => void;

/**
 * SignIn's drawing into `#root`, in the viewer's language and theme, with its language switch; refused without `#root`.
 *
 * @remarks
 * On a copy with no workspace yet (`isEmpty`) it says who will own it.
 */
export function drawingSignIn(window: SignInHost, isEmpty = false): DrawSignIn {
  const [root, copy] = [pageRoot(window), isEmpty ? { emptyCopy: true } : {}];
  return (props) => {
    drawSignIn(window, root, { ...copy, ...props });
  };
}

/** Draw SignIn with these props into this root, in the viewer's language and theme, with its language switch. */
export function drawSignIn(window: SignInHost, root: PageRoot, props: SignInProps): void {
  renderWithLanguage(window, root, (choice) =>
    window.React.createElement(window.Vikha.SignIn, { ...props, ...choice }),
  );
}

/** The part of the window the sign-in screen mounts into: `#root`, the viewer's look, React and SignIn. */
export type SignInHost = PageHost<{ readonly SignIn: (props: SignInProps) => ReactElement }>;

/** The address's parts a sign-in screen reads and cleans. */
export interface Address {
  readonly location: PageAddress & { assign(url: string): void };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
}

/** The copy's start, where a sign-in ends unless it names another page. */
export const START = '/';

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

/** This address with the reason a sign-in was refused, for the page there to take. */
export function refusedAt(url: string, reason: string): string {
  const to = new URL(url);
  to.searchParams.set('signIn', reason);
  return to.href;
}

/** Entering by name: the names the copy was entered by, to pick one of, and what entering under one does. */
interface ByName {
  readonly names: readonly string[];
  readonly under: (name: string, how: PressHow) => Promise<void>;
}

/** What SignIn's ways do: start a way at the server; enter by name, null when the copy offers no entry by name. */
interface WayActions {
  readonly start: (way: string) => void;
  readonly enter: ByName | null;
}

/** SignIn's way of entering by name. */
function nameWay({ names, under }: ByName): SignInWay {
  return { id: 'name', names: names.map((name) => ({ id: name, name })), onEnter: (who, how) => under(who.name, how) };
}

/**
 * SignIn's ways for what the copy offers: the name when it can be entered by name, then Google when offered.
 *
 * @remarks
 * A refused entry rejects, and SignIn shows the reason under the name. A copy offers no other way: no password and no
 * code by e-mail.
 */
export function waysOf(offered: readonly string[], { start, enter }: WayActions): SignInWay[] {
  const byName: SignInWay[] = enter === null ? [] : [nameWay(enter)];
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

/** Where the sign-in ends when not on the page the person is on, and what the session says of the copy and the person. */
interface Arrival extends Pick<PageSession, 'isEmpty' | 'outsider'> {
  readonly page?: string;
  /** Who has just signed out here; nothing when nobody has. */
  readonly signedOut?: string | null;
}

/**
 * Why the person is asked to sign in, as SignIn says it: the reason the last sign-in failed, and beside it, when their
 * account is not in the workspace's team, which one it is.
 *
 * @knownIssue defect - each reason is the server's English sentence, whatever the page's language (#689)
 */
function reasonProps(refusal: string | null, email: string | null): Pick<SignInProps, 'refused' | 'error'> {
  return email === null ? { error: refusal } : { refused: { email }, error: refusal };
}

/**
 * Mount the sign-in screen into `#root`, in the viewer's language and theme, with its language switch; the sign-in ends
 * on `page`, the one the person is on unless given.
 */
export function mountSignIn(window: SignInHost & Address, { page, isEmpty, outsider, signedOut }: Arrival = {}): void {
  const draw = drawingSignIn(window, isEmpty);
  const refusal = takeRefusal(window);
  const start = (way: string): void => {
    window.location.assign(startOf(way, page ?? pageOf(window.location)));
  };
  draw({
    ways: waysOf(['google'], { start, enter: null }),
    ...reasonProps(refusal, outsider?.email ?? null),
    ...signedOutProps(signedOut),
  });
}
