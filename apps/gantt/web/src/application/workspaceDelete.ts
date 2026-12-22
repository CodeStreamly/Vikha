// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page where the copy's owner deletes the workspace for good, by typing its name: who may open it, the delete,
 * and the way out.
 *
 * @remarks
 * An agent sends the person here (MCP's `delete_workspace`), naming its workspace in the link: the page opens that one
 * first, so the workspace deleted is the one asked about. The page is the only place the workspace is deleted. A
 * person not signed in is asked to on this page, and is back on it once they are. Whether they are the owner is the
 * server's to say: its refusal is shown in the form and is no fault of the page; any other failure is also reported.
 */
import { orReported } from './fallback.ts';
import { mustSignIn, readSession, type PageSession, type SessionSource } from './session.ts';
import { RequestRefusedError, type ErrorReporter, type WorkspaceServer } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import type { WorkspaceSource } from './workspaces.ts';

/** Where a person goes from this page: the copy's start, which says what is wrong, or shows the empty copy's next step. */
export const START = '/';

/** The servers the page asks, where its failures go, and how the browser is sent on. */
interface DeletePorts {
  readonly session: SessionSource;
  readonly workspace: WorkspaceServer;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
}

/**
 * What opening the page takes: its servers without the delete, the switch to the workspace the link names, and the ways
 * into the copy shown on the page itself.
 */
interface OpeningPorts extends Omit<DeletePorts, 'workspace'> {
  readonly workspaces: Pick<WorkspaceSource, 'open'>;
  readonly askToSignIn: (session: PageSession) => void;
}

/** Whether the workspace the link names is open: at once when it names none; a failure to open it is reported. */
async function isOpened({ workspaces, reporter }: OpeningPorts, asked: string | null): Promise<boolean> {
  if (asked === null || asked === '') return true;
  const opening = (): Promise<true> => workspaces.open(asked).then(() => true);
  return (await orReported(opening, reporter, { action: 'open the workspace to delete' })) ?? false;
}

/**
 * Whether the form is shown: yes to a person signed in, once the workspace the link names (`asked`) is open.
 *
 * @remarks
 * One not signed in is asked to, here. A person who cannot open the workspace, and anyone while the session cannot be
 * read, is sent to the start.
 */
export async function openDelete(ports: OpeningPorts, asked: string | null): Promise<boolean> {
  const session = await readSession(ports.session, ports.reporter);
  if (mustSignIn(session)) {
    ports.askToSignIn(session);
    return false;
  }
  if (session.person !== null && (await isOpened(ports, asked))) return true;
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
