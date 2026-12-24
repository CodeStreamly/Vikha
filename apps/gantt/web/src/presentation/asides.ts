// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pages a person who is in opens in place of the copy: the steps of making a workspace, the first visit to one
 * joined and the list to pick one from, each drawn over their workspaces as the server lists them.
 */
import type { ErrorReporter } from '../application/ports.ts';
import type { ProfileStore } from '../application/profile.ts';
import type { OwnSession, SignedInPerson } from '../application/session.ts';
import { readWorkspaces, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';
import { mountFirstVisit } from './firstVisit.ts';
import { mountPick } from './pick.ts';
import { mountSteps } from './workspaceSteps.ts';

/** The window each of the pages mounts into. */
type AsidesHost = Parameters<typeof mountSteps>[0] &
  Parameters<typeof mountFirstVisit>[0] &
  Parameters<typeof mountPick>[0];

/** What the pages need: the workspaces at the server, where a name and photo are kept, entering by name. */
interface AsidesDeps {
  readonly workspaces: { readonly source: WorkspaceSource; readonly reporter: ErrorReporter };
  readonly store: Pick<ProfileStore, 'keep'>;
  readonly enter: (name: string) => Promise<string | null>;
}

/** The pages, each resolving once it is drawn. */
interface Asides {
  readonly make: (person: SignedInPerson) => Promise<void>;
  readonly join: (person: SignedInPerson) => Promise<void>;
  readonly pick: (session: OwnSession) => Promise<void>;
  /** The list over workspaces the page has read already. */
  readonly choose: (session: OwnSession, rows: readonly WorkspaceRow[] | null) => Promise<void>;
}

/** The pages of this window. */
export function asidesOf(window: AsidesHost, { workspaces, store, enter }: AsidesDeps): Asides {
  const read = (): Promise<readonly WorkspaceRow[] | null> => readWorkspaces(workspaces.source, workspaces.reporter);
  const choose: Asides['choose'] = (session, rows) => mountPick(window, { ...workspaces, session, rows, enter });
  return {
    make: async (person) => {
      mountSteps(window, { ...workspaces, person, rows: await read() });
    },
    join: async (person) => {
      mountFirstVisit(window, { person, rows: await read(), store, reporter: workspaces.reporter });
    },
    pick: async (session) => choose(session, await read()),
    choose,
  };
}
