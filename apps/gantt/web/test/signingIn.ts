// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's test data for signing in, invented: the person a session names, and who they are in the tracker.
 */
import type { MemberRights } from '@vikha/domain';
import type { arrive } from '../src/presentation/arriving.ts';
import type { GanttAppProps, NewWorkspace, PressHow, SignInProps } from '../../design-system/index.d.ts';
import type { Host } from '../src/presentation/host.ts';
import type { SignedInHere } from '../src/presentation/signedIn.ts';
import type { SwitcherHere } from '../src/presentation/switcher.ts';
import type { PageSession, SessionSource, SignedInPerson } from '../src/application/session.ts';
import type { MatchOffer } from '../src/application/match.ts';
import type { AskedWorkspace, WorkspaceRow, WorkspaceSource } from '../src/application/workspaces.ts';
import { fakeNamedCall } from './calls.ts';
import { makeEmail } from './fixtures.ts';

/** What this role may do, with nothing changed by hand, for one who is in: the owner unless changed. */
export function makeRights(over: Partial<MemberRights> = {}): MemberRights {
  return { role: 'owner', access: {}, state: 'active', ...over };
}

/** Dana signed in, who is dev-1 in the team and the workspace's owner; `over` changes some of it. */
export function makeSignedInPerson(over: Partial<SignedInPerson> = {}): SignedInPerson {
  const shown = { name: 'Dana Reyes', email: makeEmail(), picture: null };
  return { ...shown, member: 'dev-1', role: 'owner', rights: makeRights(), ...over };
}

/** How a button of the sign-in screens was pressed: once, and not taken back. */
export function makePress(): PressHow {
  return { signal: new AbortController().signal };
}

/** How a button was pressed that the person has pressed again since. */
export function makeTakenBack(): PressHow {
  return { signal: AbortSignal.abort() };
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
    ...makeSignedInPerson(),
    place: 'vikha.local',
    onSignOut: () => Promise.resolve(),
    tracker: {},
    switcher: makeSwitcherHere(),
    refusal: null,
    ...over,
  };
}

/**
 * The tracker's people offered to the person who entered: Trackly's Dana (dev-1) and Pat (pm-1), nobody matched yet.
 */
export function makeMatchOffer(over: Partial<MatchOffer> = {}): MatchOffer {
  const people = [
    { id: 'dev-1', name: 'Dana' },
    { id: 'pm-1', name: 'Pat' },
  ];
  return { tracker: 'Trackly', people, current: null, asks: true, ...over };
}

/**
 * The design system's globals for a fake window: GanttApp and SignIn drawn as elements, SignIn's props written to
 * `seen`.
 */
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

/**
 * Acme, the workspace open, entered by Dana's account as its owner, alone in it and in last on 7 December; `over`
 * changes some of it.
 */
export function makeWorkspaceRow(over: Partial<WorkspaceRow> = {}): WorkspaceRow {
  const row = { id: 'ws-1', name: 'Acme', email: makeEmail(), url: null, logo: null, current: true, expired: false };
  return { ...row, person: null, members: 1, lastIn: '2026-12-07', role: 'owner', ...over };
}

/**
 * Acme as the server lists it once its sign-in ran out: nothing told of it but whose it is; `over` changes some of it.
 */
export function makeRanOutRow(over: Partial<WorkspaceRow> = {}): WorkspaceRow {
  return makeWorkspaceRow({ role: null, members: null, lastIn: null, current: false, expired: true, ...over });
}

/** The switcher with no list read, whose switch, «Add» and way back in do nothing; `over` changes some of it. */
export function makeSwitcherHere(over: Partial<SwitcherHere> = {}): SwitcherHere {
  return {
    rows: null,
    opening: () => null,
    onSwitch: () => undefined,
    onAdd: () => undefined,
    onSignIn: () => undefined,
    ...over,
  };
}

/**
 * Two workspaces entered: Acme, open, by Dana's account as its owner; Lumen Works by the name Dana, one of its four.
 */
export function makeTwoWorkspaceRows(): WorkspaceRow[] {
  const byName = { email: null, person: 'Dana', members: 4, lastIn: '2026-12-03' };
  return [
    makeWorkspaceRow(),
    makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works', ...byName, role: 'member', current: false }),
  ];
}

/** Lumen Works asked for at `lumen-works`, started empty; `over` changes some of it. */
export function makeAskedWorkspace(over: Partial<AskedWorkspace> = {}): AskedWorkspace {
  return { name: 'Lumen Works', address: 'lumen-works', start: 'empty', person: null, ...over };
}

/**
 * A fake of the server's switcher: its list (an Error refuses it), and every switch, add and question about an address
 * answered alike (null: done, and only `lumen-works` is free; an Error: refused), the workspace opened at this address
 * (null: none), each kept in `steps`.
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
    add: ({ name, address, start, person }) => {
      const seen = person === null ? '' : `, seen as ${person.name} with ${person.picture ?? 'no photo'}`;
      return act(`add ${name} at ${address}, ${start}${seen}`).then(() => url);
    },
    isFree: (address) => act(`ask ${address}`).then(() => address === 'lumen-works'),
  };
  return { source, steps };
}

/** Every screen a person may arrive at, each saying in `steps` what it was given. */
export function makeScreens(steps: string[]): Parameters<typeof arrive>[2] {
  return {
    nowhere: (_window, home) => steps.push(`no workspace, home is ${home}`),
    lead: (url) => steps.push(`on to ${url}`),
    sayWho: ({ names }) => steps.push(`name ${names.join()}`),
    signIn: () => steps.push('sign in'),
    invite: ({ person }) => steps.push(`invitation for ${person?.name ?? 'nobody'}`),
    make: ({ person, copyAddress }) =>
      steps.push(`new workspace for ${person.name}${copyAddress === undefined ? '' : ` of ${copyAddress}`}`),
    join: ({ name }) => steps.push(`first visit of ${name}`),
    pick: ({ person }) => steps.push(`workspaces of ${person.name}`),
    wait: ({ waiting }) => steps.push(`in no workspace: ${waiting.name}`),
    open: ({ person }, refusal) =>
      steps.push(`open for ${person?.name ?? 'nobody'}${refusal === null ? '' : `, saying ${refusal}`}`),
  };
}

/** Lumen Works as the steps hand it over, its address said and started empty; `over` changes some of it. */
export function makeNewWorkspace(over: Partial<NewWorkspace> = {}): NewWorkspace {
  return { name: 'Lumen Works', address: 'lumen-works', person: null, start: 'empty', tasksIn: null, ...over };
}
