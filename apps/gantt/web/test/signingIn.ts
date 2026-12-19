// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for signing in, invented: the person a session names, and who they are in the tracker.
 */
import type { GanttAppProps, SignInProps } from '../../design-system/index.d.ts';
import type { Host } from '../src/presentation/ganttPage.ts';
import type { SignedInHere } from '../src/presentation/signedIn.ts';
import type { SignedInPerson } from '../src/application/session.ts';
import type { MatchOffer } from '../src/application/match.ts';
import { makeEmail } from './fixtures.ts';

/** Dana signed in, who is dev-1 in the team and the workspace's owner; `over` changes some of it. */
export function makeSignedInPerson(over: Partial<SignedInPerson> = {}): SignedInPerson {
  return { name: 'Dana Reyes', email: makeEmail(), member: 'dev-1', role: 'owner', ...over };
}

/** Dana signed in at vikha.local as the team's dev-1 and the workspace's owner, with a sign-out that does nothing. */
export function makeSignedInHere(over: Partial<SignedInHere> = {}): SignedInHere {
  return {
    member: 'dev-1',
    email: makeEmail(),
    role: 'owner',
    place: 'vikha.local',
    onSignOut: () => undefined,
    tracker: {},
    ...over,
  };
}

/** The tracker's people offered to the person who entered: Trackly's Dana (dev-1) and Pat (pm-1), nobody matched yet. */
export function makeMatchOffer(over: Partial<MatchOffer> = {}): MatchOffer {
  const people = [
    { id: 'dev-1', name: 'Dana' },
    { id: 'pm-1', name: 'Pat' },
  ];
  return { tracker: 'Trackly', people, current: null, asks: true, ...over };
}

/** The design system's globals for a fake window: GanttApp and SignIn drawn as elements, SignIn's props written to `seen`. */
export function makeVikha(seen: SignInProps[]): Host['Vikha'] {
  return {
    GanttApp: (props: GanttAppProps) => ({ type: 'GanttApp', props, key: null }),
    SignIn: (props) => {
      seen.push(props);
      return { type: 'SignIn', props, key: null };
    },
    GanttSettings: { shared: ({ lang: _lang, theme: _theme, ...shared }) => shared },
  };
}
