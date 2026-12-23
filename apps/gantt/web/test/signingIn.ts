// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for signing in, invented: the person a session names, and who they are in the tracker.
 */
import type { GanttAppProps, SignInProps } from '../../design-system/index.d.ts';
import type { Host } from '../src/presentation/ganttPage.ts';
import type { SignedInHere } from '../src/presentation/signedIn.ts';
import type { SwitcherHere } from '../src/presentation/switcher.ts';
import type { PageSession, SessionSource, SignedInPerson } from '../src/application/session.ts';
import type { MatchOffer } from '../src/application/match.ts';
import type { WorkspaceRow, WorkspaceSource } from '../src/application/workspaces.ts';
import { fakeNamedCall } from './calls.ts';
import { makeEmail } from './fixtures.ts';

/** Dana signed in, who is dev-1 in the team and the workspace's owner; `over` changes some of it. */
export function makeSignedInPerson(over: Partial<SignedInPerson> = {}): SignedInPerson {
  return { name: 'Dana Reyes', email: makeEmail(), member: 'dev-1', role: 'owner', picture: null, ...over };
}

/** A session source answering this session, or failing with this error. */
export function fakeSession(session: PageSession | Error): SessionSource {
  return {
    read: () => (session instanceof Error ? Promise.reject(session) : Promise.resolve(session)),
    signOut: () => Promise.resolve(),
  };
}

/**
 * Dana signed in at vikha.local as the team's dev-1 and the workspace's owner, with a sign-out that does nothing and
 * a switcher whose list could not be read.
 */
export function makeSignedInHere(over: Partial<SignedInHere> = {}): SignedInHere {
  return {
    name: 'Dana Reyes',
    email: makeEmail(),
    picture: null,
    member: 'dev-1',
    role: 'owner',
    place: 'vikha.local',
    onSignOut: () => undefined,
    tracker: {},
    switcher: makeSwitcherHere(),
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

/** Acme, the workspace open, entered by Dana's account as its owner; `over` changes some of it. */
export function makeWorkspaceRow(over: Partial<WorkspaceRow> = {}): WorkspaceRow {
  return { id: 'ws-1', name: 'Acme', email: makeEmail(), role: 'owner', current: true, expired: false, ...over };
}

/** The switcher with no list read, whose switch, «Add» and way back in do nothing; `over` changes some of it. */
export function makeSwitcherHere(over: Partial<SwitcherHere> = {}): SwitcherHere {
  return {
    rows: null,
    opening: () => null,
    onSwitch: () => undefined,
    onAdd: () => Promise.resolve(),
    onSignIn: () => undefined,
    ...over,
  };
}

/** Two workspaces entered: Acme, open, by Dana's account as its owner; Lumen Works by the name Dana, as a member. */
export function makeTwoWorkspaceRows(): WorkspaceRow[] {
  return [
    makeWorkspaceRow(),
    makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works', email: null, role: 'member', current: false }),
  ];
}

/**
 * A fake of the server's switcher: its list (an Error refuses it), and every switch and add answered alike (null: done;
 * an Error: refused), at this address (null: none), each kept in `steps`.
 */
export function fakeWorkspaceSource(
  list: readonly WorkspaceRow[] | Error = [],
  refusal: Error | null = null,
  url: string | null = null,
): { readonly source: WorkspaceSource; readonly steps: string[] } {
  const { names: steps, call: act } = fakeNamedCall(refusal);
  const source: WorkspaceSource = {
    list: () => (list instanceof Error ? Promise.reject(list) : Promise.resolve(list)),
    open: (id) => act(`open ${id}`).then(() => url),
    add: (name) => act(`add ${name}`).then(() => url),
  };
  return { source, steps };
}
