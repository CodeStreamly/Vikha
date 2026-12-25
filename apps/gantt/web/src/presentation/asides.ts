// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pages opened in place of the copy: the steps of making a workspace, the first visit to one joined and the list to
 * pick one from, each drawn over the person's workspaces as the server lists them; and what somebody in none is shown,
 * the steps of their first or the list.
 *
 * @remarks
 * The invitations are asked for once the workspaces are read, never beside them: both renew the browser's sessions, and
 * a session is renewed once. A page that opens into a workspace never asks for them.
 */
import type { ErrorReporter } from '../application/ports.ts';
import type { ProfileStore } from '../application/profile.ts';
import {
  canManageCopy,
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
import { signsIn } from '../application/who.ts';
import {
  isNoneOpen,
  mustPick,
  readWorkspaces,
  type WorkspaceRow,
  type WorkspaceSource,
} from '../application/workspaces.ts';
import { mountFirstVisit } from './firstVisit.ts';
import { isPicking, mountPick, PICK_PAGE } from './pick.ts';
import { isMakingWorkspace, mountSteps } from './workspaceSteps.ts';

/** The window each of the pages mounts into. */
type AsidesHost = Parameters<typeof mountSteps>[0] &
  Parameters<typeof mountFirstVisit>[0] &
  Parameters<typeof mountPick>[0];

/**
 * What the pages need: the workspaces and invitations at the server, where a name and photo are kept, entering by name.
 */
interface AsidesDeps {
  readonly workspaces: { readonly source: WorkspaceSource; readonly reporter: ErrorReporter };
  readonly invited: WaitingInvitationSource;
  readonly store: Pick<ProfileStore, 'keep'>;
  readonly enter: (name: string) => Promise<string | null>;
}

/** The pages, each resolving once it is drawn. */
interface Asides {
  readonly make: (person: SignedInPerson) => Promise<void>;
  readonly join: (person: SignedInPerson) => Promise<void>;
  readonly pick: (session: OwnSession) => Promise<void>;
  /** Somebody in no workspace: the steps of making theirs at once, or the list of the invitations that wait for them. */
  readonly wait: (session: WaitingSession) => Promise<void>;
  /** The list over workspaces the page has read already, when the person is to pick; whether it was shown. */
  readonly choose: (session: OwnSession, rows: readonly WorkspaceRow[] | null) => Promise<boolean>;
}

/** What the list shows: whose it is, their workspaces and invitations. */
type Listed = Pick<Parameters<typeof mountPick>[1], 'whose' | 'rows' | 'invitations'>;

/**
 * Whether somebody in no workspace is shown the steps in place of the list.
 *
 * @remarks
 * They are when they may make one and nothing waits for them, until they leave the steps for the list, and when they
 * choose their own workspace there; the same in a copy that holds none.
 */
function isMakingFirst(
  { waiting }: WaitingSession,
  search: string,
  invitations: readonly WaitingInvitation[],
): boolean {
  if (!waiting.canAdd) return false;
  if (isMakingWorkspace(search)) return true;
  return invitations.length === 0 && !isPicking(search);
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
  const own = ({ person: { name, email }, ...session }: OwnSession): Listed['whose'] => ({
    name,
    email,
    canAdd: canManageCopy(session),
  });
  return {
    make: async (person) => {
      mountSteps(window, { ...workspaces, person, rows: await read() });
    },
    join: async (person) => {
      mountFirstVisit(window, { person, rows: await read(), store, reporter: workspaces.reporter });
    },
    pick: async (session) => {
      const rows = await read();
      const invitations = rows === null ? [] : await waiting(session);
      await list(session, { whose: own(session), rows, invitations });
    },
    wait: async (session) => {
      const [{ waiting: whose }, invitations] = [session, await waiting(session)];
      if (isMakingFirst(session, window.location.search, invitations)) {
        mountSteps(window, { ...workspaces, person: { ...whose, picture: null }, rows: [], leavesTo: PICK_PAGE });
      } else await list(session, { whose, rows: [], invitations });
    },
    choose: async (session, rows) => {
      const invitations = isNoneOpen(rows) ? await waiting(session) : [];
      if (!mustPick(rows, invitations)) return false;
      await list(session, { whose: own(session), rows, invitations });
      return true;
    },
  };
}
