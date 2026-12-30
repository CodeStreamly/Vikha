// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's test data for the list of a person's workspaces: Dana's rows, and the list opened over them. */
import type { SignInProps } from '../../design-system/index.d.ts';
import type { WaitingInvitation } from '../src/application/waitingInvitations.ts';
import type { WorkspaceRow } from '../src/application/workspaces.ts';
import { mountPick } from '../src/presentation/pick.ts';
import { makeEmail, reporter } from './fixtures.ts';
import { fakeWaiting } from './inviting.ts';
import { fakeEnter, keptProps, makeAddress, makeSeen, mountedWith, type Look, type Seen } from './mounting.ts';
import { fakeWorkspaceSource, makeWorkspaceRow } from './signingIn.ts';

/**
 * How the list is opened: whose, the copy's ways in and names, the server's refusal, the address workspaces open at.
 */
interface Opening {
  readonly whose?: Partial<Parameters<typeof mountPick>[1]['whose']>;
  readonly invitations?: readonly WaitingInvitation[];
  readonly ways?: readonly string[];
  readonly names?: readonly string[];
  readonly refusal?: Error;
  readonly url?: string;
  readonly search?: string;
  readonly look?: Look;
}

/** The server that opens a workspace and accepts an invitation as this opening says, keeping both in the same steps. */
function makeServer({ refusal, url }: Opening) {
  const { source, steps } = fakeWorkspaceSource([], refusal, url);
  const { source: invited } = fakeWaiting({ ...(refusal && { refusal }), ...(url && { url }) }, steps);
  return { source, invited, steps };
}

/** The list as it was opened: every drawing of it, what was asked and where the page went, and what was reported. */
interface OpenedList {
  readonly seen: Seen<SignInProps>;
  readonly steps: string[];
  readonly reports: ReturnType<typeof reporter>['reports'];
  readonly props: SignInProps | undefined;
  readonly last: () => SignInProps | undefined;
}

/** The list opened over these rows by Dana, on the internet unless the ways say otherwise; what it drew and did. */
export async function makeList(rows: readonly WorkspaceRow[] | null, opening: Opening = {}): Promise<OpenedList> {
  const { invitations = [], ways = ['google'], names = [], search = '?pick=workspace', look } = opening;
  const [{ steps, ...server }, seen, heard] = [makeServer(opening), makeSeen<SignInProps>(), reporter()];
  const window = {
    ...mountedWith(seen, { SignIn: keptProps('SignIn', seen.props) }, look === undefined ? {} : { look }),
    ...makeAddress(steps, { pathname: '/', search }),
  };
  const enter = fakeEnter(steps);
  const whose = { name: 'Dana Reyes', email: makeEmail('dana'), canAdd: true, ...opening.whose };
  await mountPick(window, { whose, session: { ways, names }, rows, invitations, ...server, reporter: heard, enter });
  return { seen, steps, reports: heard.reports, props: seen.props.at(-1), last: () => seen.props.at(-1) };
}

/** Two workspaces of Dana's account, none open. */
export function makeUnopened(): WorkspaceRow[] {
  return [makeWorkspaceRow({ current: false }), makeWorkspaceRow({ id: 'ws-2', name: 'Lumen Works', current: false })];
}
