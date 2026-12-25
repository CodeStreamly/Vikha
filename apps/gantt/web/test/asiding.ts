// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's test data for the pages opened in place of the copy: Dana's window with them, and the sessions they open for. */
import type { JoinPageProps, SignInProps, WorkspaceStepsProps } from '../../design-system/index.d.ts';
import type { OwnSession, WaitingSession } from '../src/application/session.ts';
import type { WaitingInvitation } from '../src/application/waitingInvitations.ts';
import type { WorkspaceRow } from '../src/application/workspaces.ts';
import { asidesOf } from '../src/presentation/asides.ts';
import { reporter } from './fixtures.ts';
import { fakeWaiting } from './inviting.ts';
import { keptProps, makeAddress, makeSeen, mountedWith } from './mounting.ts';
import { fakeWorkspaceSource, makeSignedInPerson } from './signingIn.ts';

/** Lumen Works' own address. */
export const LUMEN = 'https://lumen.vikha.local';

/** The pages, what each drew, where the page went and what it asked, and what was reported. */
interface AsidesSeen {
  readonly asides: ReturnType<typeof asidesOf>;
  readonly made: WorkspaceStepsProps[];
  readonly joined: JoinPageProps[];
  readonly picked: SignInProps[];
  readonly steps: string[];
  readonly reports: ReturnType<typeof reporter>['reports'];
}

/** The page's address: its query alone, or more of it. */
type At =
  string | { readonly search?: string; readonly hash?: string; readonly hostname?: string; readonly host?: string };

/**
 * The asides of Dana's page, the server listing these workspaces and invitations; what each drew, the steps, the
 * reports.
 *
 * @remarks
 * A workspace opened or made there opens at Lumen Works' address.
 */
export function makeAsides(listed: WorkspaceRow[] | Error, waiting: WaitingInvitation[] = [], at: At = ''): AsidesSeen {
  const [{ source, steps }, heard] = [fakeWorkspaceSource(listed, null, LUMEN), reporter()];
  const [made, joined, picked] = [[] as WorkspaceStepsProps[], [] as JoinPageProps[], [] as SignInProps[]];
  const drawn = {
    WorkspaceSteps: keptProps('WorkspaceSteps', made),
    JoinPage: keptProps('JoinPage', joined),
    SignIn: keptProps('SignIn', picked),
  };
  const address = makeAddress(steps, { pathname: '/', search: '', ...(typeof at === 'string' ? { search: at } : at) });
  const window = {
    ...mountedWith(makeSeen<object>(), drawn),
    ...address,
    location: { host: 'vikha.local', ...address.location },
  };
  const store = { keep: () => Promise.resolve() };
  const { source: invited } = fakeWaiting({ list: waiting }, steps);
  const deps = { workspaces: { source, reporter: heard }, invited, store, enter: () => Promise.resolve(null) };
  return { asides: asidesOf(window, deps), made, joined, picked, steps, reports: heard.reports };
}

/** Dana's session where an account signs in. */
export function makeDanas(): OwnSession {
  return { person: makeSignedInPerson(), ways: ['google'], names: [] };
}

/** Ola's session, a name in no workspace of a copy on its own machine; `over` changes some of it. */
export function makeInNone(over: Partial<WaitingSession> = {}): WaitingSession {
  const waiting = { name: 'Ola', email: null, canAdd: true };
  return { person: null, ways: ['google', 'name'], names: ['Ola'], waiting, ...over };
}
