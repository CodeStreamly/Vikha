// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher (#245): every workspace this browser entered, opening another, and making a new one.
 *
 * @remarks
 * The server keeps which workspace is open (a cookie), so a switch or an add reloads the page: everything it shows is
 * read again from the workspace opened, nothing of the one before is kept, and a later reload opens it again.
 */
import type { AccessRole } from '@vikha/domain';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/**
 * One workspace the browser entered: its id and name, the sign-in it is entered with (a name typed or an account's
 * email), the person's role there (null when the sign-in ran out), whether it is the one open, and whether its
 * sign-in ran out.
 */
export interface WorkspaceRow {
  readonly id: string;
  readonly name: string;
  readonly signIn: string;
  readonly role: AccessRole | null;
  readonly current: boolean;
  readonly expired: boolean;
}

/** The server's workspace switcher (`GET` and `POST /api/workspaces`, `PUT /api/session`). */
export interface WorkspaceSource {
  /** Every workspace the browser entered; rejects when the server cannot be reached or answers something else. */
  list(): Promise<readonly WorkspaceRow[]>;
  /** Open this workspace; rejects when the server refuses, a workspace no sign-in of this browser belongs to too. */
  open(id: string): Promise<void>;
  /** Make an empty workspace with this name, owned by the person, and open it; rejects when the server refuses. */
  add(name: string): Promise<void>;
}

/** What a switch or an add needs: the server, where a refusal goes, and the reload onto the workspace opened. */
export interface Switching {
  readonly source: WorkspaceSource;
  readonly reporter: ErrorReporter;
  readonly reload: () => void;
}

/** The workspaces the browser entered, or null once a failure to read them is reported. */
export function readWorkspaces(
  source: WorkspaceSource,
  reporter: ErrorReporter,
): Promise<readonly WorkspaceRow[] | null> {
  return orReported(() => source.list(), reporter, { action: 'read the workspaces' });
}

/** Do the change at the server, then reload, resolving true; a refusal is reported and the page stays: false. */
async function thenReload(at: Switching, change: () => Promise<void>, action: string): Promise<boolean> {
  try {
    await change();
  } catch (error: unknown) {
    at.reporter.report(error, { action });
    return false;
  }
  at.reload();
  return true;
}

/** Open another workspace, then reload the page onto it; false when the server refused and the page stays. */
export function switchWorkspace(at: Switching, id: string): Promise<boolean> {
  return thenReload(at, () => at.source.open(id), 'switch the workspace');
}

/** Make a new empty workspace of the person's own under this name, then reload onto it; false when refused. */
export function addWorkspace(at: Switching, name: string): Promise<boolean> {
  return thenReload(at, () => at.source.add(name), 'add a workspace');
}
