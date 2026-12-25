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
import type { AccessRole } from '@vikha/domain';
import { mustSignIn, readSession, type PageSession, type SessionSource, type SignedInPerson } from './session.ts';
import { RequestRefusedError, type ErrorReporter, type WorkspaceServer } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import { readWorkspaces, type WorkspaceSource } from './workspaces.ts';

/** Where a person goes from this page: the copy's start, which says what is wrong, or shows the empty copy's next step. */
const START = '/';

/** What the page's form is told: who is signed in, the workspace open, and their role in it. */
export interface Deleting {
  readonly person: SignedInPerson;
  readonly workspace: { readonly id: string; readonly name: string };
  readonly role: AccessRole | null;
}

/** The server that deletes, where its failures go, and how the browser is sent on. */
interface DeletePorts {
  readonly workspace: WorkspaceServer;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
}

/**
 * What opening the page takes: the session, the workspaces entered with the switch to the one the link names, and the
 * ways into the copy shown on the page itself.
 */
interface OpeningPorts extends Omit<DeletePorts, 'workspace'> {
  readonly session: SessionSource;
  readonly workspaces: Pick<WorkspaceSource, 'open' | 'list'>;
  readonly askToSignIn: (session: PageSession) => void;
}

/** Whether the workspace the link names is open: at once when it names none; a failure to open it is reported. */
async function isOpened({ workspaces, reporter }: OpeningPorts, asked: string | null): Promise<boolean> {
  if (asked === null || asked === '') return true;
  const opening = (): Promise<true> => workspaces.open(asked).then(() => true);
  return (await orReported(opening, reporter, { action: 'open the workspace to delete' })) ?? false;
}

/** The workspace open once the link's is, as this person deletes it; null when none is, or it could not be read. */
async function deletingNow(
  ports: OpeningPorts,
  asked: string | null,
  person: SignedInPerson,
): Promise<Deleting | null> {
  if (!(await isOpened(ports, asked))) return null;
  const rows = await readWorkspaces(ports.workspaces, ports.reporter);
  const open = rows?.find((row) => row.current);
  return open === undefined ? null : { person, workspace: { id: open.id, name: open.name }, role: open.role };
}

/**
 * What the form is told, for a person signed in, once the workspace the link names (`asked`) is open; null when no form
 * is shown.
 *
 * @remarks
 * One not signed in is asked to, here. A person who cannot open the workspace, somebody in none, and anyone while the session or the
 * workspaces cannot be read, is sent to the start.
 */
export async function openDelete(ports: OpeningPorts, asked: string | null): Promise<Deleting | null> {
  const session = await readSession(ports.session, ports.reporter);
  if (session.waiting === undefined && mustSignIn(session)) {
    ports.askToSignIn(session);
    return null;
  }
  const shown = session.person === null ? null : await deletingNow(ports, asked, session.person);
  if (shown === null) ports.go(START);
  return shown;
}

/** The server's refusal is shown in the form; any other failure is also reported. */
const REFUSED = { kind: RequestRefusedError, action: 'delete the workspace' };

/**
 * Delete the workspace, named as the confirmation, then go to the copy's start; answers as the design's delete hears it.
 *
 * @remarks
 * Rejects when it was not deleted, so the form says why and stays; a failure that is not the server's refusal is
 * also reported.
 */
export async function deleteWorkspace(ports: DeletePorts, { name }: { readonly name: string }): Promise<{ ok: true }> {
  await reportedUnless(ports.reporter, REFUSED, () => ports.workspace.remove(name));
  ports.go(START);
  return { ok: true };
}
