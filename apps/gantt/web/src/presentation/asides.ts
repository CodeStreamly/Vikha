// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pages opened in place of the copy: the steps of making a workspace, the first visit to one joined and the list to
 * pick one from, each drawn over the person's workspaces as the server lists them; and what somebody in none is shown,
 * the steps of their first or the list.
 *
 * @remarks
 * The invitations are asked for once the workspaces are read, never beside them: both renew the browser's sessions, and
 * a session is renewed once. A page that opens into a workspace never asks for them. At the copy's own address, where
 * workspaces have theirs, none is open (`ownAddress.ts`): the only one, and one just joined, open at their own.
 */
import { onlyHere, openHere } from '../application/ownAddress.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { ProfileStore } from '../application/profile.ts';
import {
  makesWorkspaces,
  type OwnSession,
  type PageSession,
  type SignedInPerson,
  type WaitingSession,
} from '../application/session.ts';
import {
  readInvitations,
  type WaitingInvitation,
  type WaitingInvitationSource,
} from '../application/waitingInvitations.ts';
import { PICK_PAGE, type SignInRefusal } from '../application/signInPage.ts';
import { signsIn, type Enter } from '../application/who.ts';
import {
  isNoneOpen,
  mustPick,
  readWorkspaces,
  type WorkspaceRow,
  type WorkspaceSource,
} from '../application/workspaces.ts';
import { mountFirstVisit } from './firstVisit.ts';
import { isLed, landingAt, type LeadHost } from './leading.ts';
import { isPicking, mountPick } from './pick.ts';
import { takeRefusal } from './signIn.ts';
import { isMakingWorkspace, mountSteps } from './workspaceSteps.ts';

/** The window each of the pages mounts into. */
type AsidesHost = Parameters<typeof mountSteps>[0] &
  Parameters<typeof mountFirstVisit>[0] &
  Parameters<typeof mountPick>[0] &
  LeadHost;

/**
 * What the pages need: the workspaces and invitations at the server, where a name and photo are kept, entering by name.
 */
interface AsidesDeps {
  readonly workspaces: { readonly source: WorkspaceSource; readonly reporter: ErrorReporter };
  readonly invited: WaitingInvitationSource;
  readonly store: Pick<ProfileStore, 'keep'>;
  readonly enter: Enter;
}

/** The pages, each resolving once it is drawn. */
interface Asides {
  readonly make: (session: OwnSession) => Promise<void>;
  readonly join: (person: SignedInPerson) => Promise<void>;
  readonly pick: (session: OwnSession) => Promise<void>;
  /**
   * Somebody in no workspace: the steps of making theirs at once, or the list of the invitations that wait for them,
   * with why their sign-in with another account was refused.
   */
  readonly wait: (session: WaitingSession) => Promise<void>;
  /**
   * In place of the plan, over workspaces the page has read already: the list when the person is to pick, or the
   * only one at its own address, either told why the sign-in that ended here was refused (null: it was not);
   * whether either was.
   */
  readonly choose: (
    session: OwnSession,
    rows: readonly WorkspaceRow[] | null,
    refusal: SignInRefusal | null,
  ) => Promise<boolean>;
}

/** What the list shows: whose it is, their workspaces and invitations, why another account's sign-in was refused. */
type Listed = Pick<Parameters<typeof mountPick>[1], 'whose' | 'rows' | 'invitations' | 'refusal' | 'land'>;

/**
 * Whether somebody in no workspace is shown the steps in place of the list.
 *
 * @remarks
 * They are when they may make one and nothing waits for them, until they leave the steps for the list, and when they
 * choose their own workspace there; the same in a copy that holds none. Back from a sign-in with another account that
 * was refused, they get the list, which says why; the steps have no place for it.
 */
function isMakingFirst(
  { waiting }: WaitingSession,
  search: string,
  { invitations, refusal }: Pick<Listed, 'invitations' | 'refusal'>,
): boolean {
  if (!waiting.canAdd) return false;
  if (isMakingWorkspace(search)) return true;
  return invitations.length === 0 && refusal === null && !isPicking(search);
}

/** Whose list it is, for a person who is in. */
function ownOf({ person: { name, email }, ...session }: OwnSession): Listed['whose'] {
  return { name, email, canAdd: makesWorkspaces(session) };
}

/**
 * The pages of this window.
 *
 * @knownIssue design - a person who is not the copy's owner is not told who installs updates and makes workspaces
 * (#472)
 */
export function asidesOf(window: AsidesHost, { workspaces, invited, store, enter }: AsidesDeps): Asides {
  const read = (): Promise<readonly WorkspaceRow[] | null> => readWorkspaces(workspaces.source, workspaces.reporter);
  const waiting = async (session: PageSession): Promise<readonly WaitingInvitation[]> =>
    signsIn(session) ? readInvitations(invited, workspaces.reporter) : [];
  const list = (session: PageSession, listed: Listed): Promise<void> =>
    mountPick(window, { ...workspaces, invited, session, enter, ...listed });
  return {
    make: async ({ person, copyAddress }) => {
      mountSteps(window, { ...workspaces, person, copyAddress, rows: await read() });
    },
    join: async (person) => {
      const rows = await read();
      const joined = rows?.find((row) => row.current);
      if (isLed(window, joined)) return;
      mountFirstVisit(window, { person, rows, store, reporter: workspaces.reporter });
    },
    pick: async (session) => {
      const rows = await read();
      const invitations = rows === null ? [] : await waiting(session);
      await list(session, { whose: ownOf(session), rows, invitations });
    },
    wait: async (session) => {
      const [{ waiting: whose, copyAddress }, invitations] = [session, await waiting(session)];
      const refusal = takeRefusal(window);
      if (isMakingFirst(session, window.location.search, { invitations, refusal })) {
        const person = { ...whose, picture: null };
        mountSteps(window, { ...workspaces, person, copyAddress, rows: [], leavesTo: PICK_PAGE });
      } else await list(session, { whose, rows: [], invitations, refusal });
    },
    choose: async (session, read, refusal) => {
      const rows = openHere(read, window.location);
      const invitations = isNoneOpen(rows) ? await waiting(session) : [];
      if (!mustPick(rows, invitations)) return isLed(window, onlyHere(rows, window.location), refusal);
      await list(session, { whose: ownOf(session), rows, invitations, refusal, land: landingAt(window) });
      return true;
    },
  };
}
