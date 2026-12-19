// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The person signed in, as GanttApp shows them: who enters changes, and the workspace switcher that holds «Sign out»
 * and who they are in the tracker.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';

/** The person signed in, as the page shows them: who they are in the team, where, and how they leave. */
export interface SignedInHere {
  /** Who enters changes; null when the team lists nobody with their email, so GanttApp asks. */
  readonly member: string | null;
  readonly email: string;
  /** Their role in the workspace, as the server says it. */
  readonly role: 'owner' | 'member';
  /** Where they are signed in: this copy's host. */
  readonly place: string;
  readonly onSignOut: () => void;
  /** Who they are in the tracker, for the workspace menu (presentation/match.ts); empty when nothing is offered. */
  readonly tracker: Pick<GanttAppProps, 'match'>;
}

/** The one workspace a signed-in person is in. */
const HERE = 'here';

/**
 * Who is entering, and the workspace switcher that holds «Sign out» with the person's role there: the author only
 * when the host knows them, so GanttApp asks otherwise.
 *
 * @knownIssue product - the copy is one workspace, named by its host, until workspaces and their names live in the
 * database; GanttApp draws «Sign out» only in the switcher, which needs a list of workspaces. (#309)
 */
export function whoProps(
  signedIn: SignedInHere | null,
): Pick<GanttAppProps, 'author' | 'onSignOut' | 'workspaces' | 'workspace' | 'onWorkspace' | 'match'> {
  if (signedIn === null) return {};
  const here = { id: HERE, name: signedIn.place, logo: null, email: signedIn.email, role: signedIn.role };
  return {
    ...(signedIn.member === null ? {} : { author: signedIn.member }),
    onSignOut: signedIn.onSignOut,
    workspaces: [here],
    workspace: HERE,
    onWorkspace: () => undefined,
    ...signedIn.tracker,
  };
}
