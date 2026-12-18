// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page where the copy's owner deletes the workspace for good, by typing its name: who may open it, the delete,
 * and the way out.
 *
 * @remarks
 * An agent sends the person here (MCP's `delete_workspace`); the page is the only place the workspace is deleted. A
 * person not signed in goes to the copy's start page, which asks them to sign in. Whether they are the owner is the
 * server's to say: its refusal is shown in the form and is no fault of the page; any other failure is also reported.
 */
import { readSession, type SessionSource } from './session.ts';
import { RequestRefusedError, type ErrorReporter, type WorkspaceServer } from './ports.ts';
import { reportedUnless } from './reporting.ts';

/** Where a person goes from this page: the copy's start, which asks to sign in, or shows the empty copy's next step. */
export const START = '/';

/** The servers the page asks, where its failures go, and how the browser is sent on. */
interface DeletePorts {
  readonly session: SessionSource;
  readonly workspace: WorkspaceServer;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
}

/** Whether the form is shown: yes to a person signed in; anyone else is sent to sign in and gets no form. */
export async function openDelete(ports: Omit<DeletePorts, 'workspace'>): Promise<boolean> {
  const session = await readSession(ports.session, ports.reporter);
  if (session.person !== null) return true;
  ports.go(START);
  return false;
}

/** The server's refusal is shown in the form; any other failure is also reported. */
const REFUSED = { kind: RequestRefusedError, action: 'delete the workspace' };

/**
 * Delete the workspace named, then go to the copy's start, now empty.
 *
 * @remarks
 * Rejects when it was not deleted, so the form says why and stays; a failure that is not the server's refusal is
 * also reported.
 */
export async function deleteWorkspace(ports: DeletePorts, name: string): Promise<void> {
  await reportedUnless(ports.reporter, REFUSED, () => ports.workspace.remove(name));
  ports.go(START);
}
