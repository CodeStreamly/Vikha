// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page where the copy's owner deletes the workspace for good, by typing its name: who may open it, the delete,
 * and the way out.
 *
 * @remarks
 * An agent sends the person here (MCP's `delete_workspace`), naming its workspace in the link: the page opens that one
 * first, so the workspace deleted is the one asked about. Opened at the copy's own address, or at another workspace's,
 * it goes to that workspace's (`ownAddress.ts`). The page is the only place the workspace is deleted. A
 * person not signed in is asked to on this page, and is back on it once they are. Whether they are the owner is the
 * server's to say: its refusal is shown in the form and is no fault of the page; any other failure is also reported.
 */
import { orReported } from './fallback.ts';
import type { AccessRole } from '../../../design-system/index.d.ts';
import { mustSignIn, readSession, type PageSession, type SessionSource, type SignedInPerson } from './session.ts';
import { ledAcross, onlyHere, openHere, type PageAt } from './ownAddress.ts';
import { PICK_PAGE } from './signInPage.ts';
import { RequestRefusedError, type ErrorReporter, type WorkspaceServer } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import { readWorkspaces, type WorkspaceRow, type WorkspaceSource } from './workspaces.ts';

/** Where a person goes from this page: the copy's start, which says what is wrong, or shows the empty copy's next step. */
const START = '/';

/** What the page's form is told: who is signed in, the workspace open, and their role in it. */
export interface Deleting {
  readonly person: SignedInPerson;
  /** `last`: the copy holds no other, so deleting it leaves the copy empty. */
  readonly workspace: { readonly id: string; readonly name: string; readonly last: boolean };
  readonly role: AccessRole | null;
}

/** The server that deletes and says who is in, where its failures go, and how the browser goes on once it is deleted. */
export interface DeletePorts {
  readonly workspace: WorkspaceServer;
  readonly session: SessionSource;
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
}

/**
 * What opening the page takes: the session, the workspaces entered with the switch to the one the link names, where the
 * page is, how it leads on by itself, and the ways into the copy shown on the page itself.
 */
interface OpeningPorts extends Omit<DeletePorts, 'workspace' | 'go'> {
  readonly workspaces: Pick<WorkspaceSource, 'open' | 'list'>;
  readonly at: PageAt;
  readonly lead: (url: string) => void;
  readonly askToSignIn: (session: PageSession) => void;
}

/** Whether the workspace the link names is open; a failure to open it is reported. */
async function isOpened({ workspaces, reporter }: OpeningPorts, asked: string): Promise<boolean> {
  const opening = (): Promise<true> => workspaces.open(asked).then(() => true);
  return (await orReported(opening, reporter, { action: 'open the workspace to delete' })) ?? false;
}

/** The workspace the link names, once it is open; where the page goes when it is none of the person's, or not known. */
async function namedNow(ports: OpeningPorts, asked: string): Promise<WorkspaceRow | string> {
  if (!(await isOpened(ports, asked))) return PICK_PAGE;
  const rows = await readWorkspaces(ports.workspaces, ports.reporter);
  return rows === null ? START : (rows.find((row) => row.id === asked) ?? PICK_PAGE);
}

/** The workspace open, at the copy's own address the only one, for a link that names none; the start when there is none. */
async function openNow(ports: OpeningPorts): Promise<WorkspaceRow | string> {
  const rows = await readWorkspaces(ports.workspaces, ports.reporter);
  return openHere(rows, ports.at)?.find((row) => row.current) ?? onlyHere(rows, ports.at) ?? START;
}

/** What the form tells this person of the workspace to delete, at its own address; else where the page goes. */
async function formFor(person: SignedInPerson, ports: OpeningPorts, asked: string | null): Promise<Deleting | string> {
  const found = await (asked === null || asked === '' ? openNow(ports) : namedNow(ports, asked));
  if (typeof found === 'string') return found;
  const { id, name, role } = found;
  return ledAcross(found, ports.at) ?? { person, workspace: { id, name, last: found.last === true }, role };
}

/**
 * Where the workspace the link names opens, for somebody signed in who is not in the one at this address; null when it is
 * none of theirs, or they are nobody.
 */
async function ownElsewhere(
  ports: OpeningPorts,
  { outsider }: PageSession,
  asked: string | null,
): Promise<string | null> {
  if (outsider === undefined) return null;
  const rows = await readWorkspaces(ports.workspaces, ports.reporter);
  const named = rows?.find((row) => row.id === asked);
  return named === undefined ? null : ledAcross(named, ports.at);
}

/**
 * What the form is told, for a person signed in, once the workspace the link names (`asked`) is open; null when no form
 * is shown.
 *
 * @remarks
 * One not signed in is asked to, here, and so is one who is not in the workspace at this address, unless the link names
 * another of theirs. At another address than the workspace's the browser goes on to the same page at its own. A link to a
 * workspace that is none of the person's leads to the list of theirs, never to a form of another; somebody in none, and
 * anyone while the session or the workspaces cannot be read, is sent to the start.
 */
export async function openDelete(ports: OpeningPorts, asked: string | null): Promise<Deleting | null> {
  const session = await readSession(ports.session, ports.reporter);
  if (session.waiting === undefined && mustSignIn(session)) {
    const own = await ownElsewhere(ports, session, asked);
    if (own === null) ports.askToSignIn(session);
    else ports.lead(own);
    return null;
  }
  const opened = session.person === null ? START : await formFor(session.person, ports, asked);
  if (typeof opened !== 'string') return opened;
  ports.lead(opened);
  return null;
}

/** A workspace deleted, as the design's delete hears it, and whether it was the copy's last, as the server said. */
export interface Deleted {
  readonly ok: true;
  readonly last: boolean;
}

/** The server's refusal is shown in the form; any other failure is also reported. */
const REFUSED = { kind: RequestRefusedError, action: 'delete the workspace' };

/**
 * Delete the workspace, named as the confirmation, then go to the copy's start; answers as the design's delete hears it.
 *
 * @remarks
 * Rejects when it was not deleted, so the form says why and stays; a failure that is not the server's refusal is
 * also reported. The address of a workspace deleted at its own is no workspace's any more, so the session read again
 * there says where the copy's own is. One that is gone already, deleted elsewhere since the page was opened, leaves the
 * browser at the start of the same address, which says that no workspace is there and leads to the copy's own.
 */
export async function deleteWorkspace(ports: DeletePorts, { name }: { readonly name: string }): Promise<Deleted> {
  const isLast = await reportedUnless(ports.reporter, REFUSED, () => ports.workspace.remove(name));
  if (isLast === null) {
    ports.go(START);
    return { ok: true, last: false };
  }
  const { home = '' } = await readSession(ports.session, ports.reporter);
  ports.go(`${home}${START}`);
  return { ok: true, last: isLast };
}
