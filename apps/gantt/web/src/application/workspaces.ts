// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces of this browser (#245): every one entered, opening another from the switcher or from the list a person
 * picks from after signing in (#388), and making a new one.
 *
 * @remarks
 * The server keeps which workspace is open (a cookie), so a switch or an add loads the page again: everything it shows
 * is read again from the workspace opened, nothing of the one before is kept, and a later reload opens it again. Where
 * the copy gives its workspaces addresses (#385) the page goes to the one opened instead, since an address shows its
 * own workspace whatever is opened from it.
 */
import type { AccessRole } from '@vikha/domain';
import { orReported } from './fallback.ts';
import { RequestRefusedError, type ErrorReporter } from './ports.ts';
import type { SentFace } from './profile.ts';
import { reported, reportedUnless } from './reporting.ts';
import type { WaitingInvitation } from './waitingInvitations.ts';

/** One workspace the browser entered. */
export interface WorkspaceRow {
  readonly id: string;
  readonly name: string;
  /** Its icon as a picture's address; null when it has none, or the sign-in ran out. */
  readonly logo: string | null;
  /** The account's address it is entered with; null when entered by name. */
  readonly email: string | null;
  /** The name it is entered by; null for an account. */
  readonly person: string | null;
  /** The person's role there; null when the sign-in ran out. */
  readonly role: AccessRole | null;
  /** The address it opens at; null where the copy gives none, or the sign-in ran out. */
  readonly url: string | null;
  /** How many people are in it; null when the sign-in ran out. */
  readonly members: number | null;
  /** The day the person last signed in there, `YYYY-MM-DD`; null when none is kept, or the sign-in ran out. */
  readonly lastIn: string | null;
  /** Whether it is the one open. */
  readonly current: boolean;
  /** Whether its sign-in ran out. */
  readonly expired: boolean;
}

/**
 * What a person asks a new workspace to be: its name, its own part of its address, the example in it or nothing, and
 * how they are seen in it (null: entered by name, so by that name).
 */
export interface AskedWorkspace {
  readonly name: string;
  readonly address: string;
  readonly start: 'example' | 'empty';
  readonly person: SentFace | null;
}

/**
 * The address asked for is not available: taken, also since it was asked about, or kept for Vikha.
 *
 * @remarks
 * `field` is what the design system's WorkspaceSteps and WorkspaceSettingsPage read to go back to the address and say
 * so there.
 */
export class AddressTakenError extends RequestRefusedError {
  readonly field = 'address';
  override readonly name = 'AddressTakenError';
}

/**
 * The server's workspace switcher (`GET` and `POST /api/workspaces`, `PUT /api/session`,
 * `GET /api/workspaces/address`).
 */
export interface WorkspaceSource {
  /** Every workspace the browser entered; rejects when the server cannot be reached or answers something else. */
  list(): Promise<readonly WorkspaceRow[]>;
  /**
   * Open this workspace, its address when it has one to open at; rejects when the server refuses, a workspace no
   * sign-in of this browser belongs to too.
   */
  open(id: string): Promise<string | null>;
  /**
   * Make a workspace as asked, owned by the person, and open it as `open` does; rejects with an
   * {@link AddressTakenError} when its address is not available, else when the server refuses.
   */
  add(asked: AskedWorkspace): Promise<string | null>;
  /** Whether a new workspace may have this address; rejects when the server does not say. */
  isFree(address: string): Promise<boolean>;
}

/** The page's start: what the address it is at holds (a view, a window open) is of the workspace before. */
const START = '/';

/** The server that says whether an address is free, and where a failure goes. */
interface Asking {
  readonly source: Pick<WorkspaceSource, 'isFree'>;
  readonly reporter: ErrorReporter;
}

/** What an add needs besides. */
interface Adding {
  readonly source: WorkspaceSource;
  readonly reporter: ErrorReporter;
  /** Go to a workspace's own address, or to the page's start. */
  readonly go: (url: string) => void;
}

/** What a switch needs besides: the page loaded again onto the workspace opened, where it has no address. */
export interface Switching extends Adding {
  readonly reload: () => void;
}

/**
 * Open another workspace, then go to its address, or reload the page onto it when it has none; false when the server
 * refused and the page stays.
 */
export async function switchWorkspace(at: Switching, id: string): Promise<boolean> {
  let url: string | null;
  try {
    url = await at.source.open(id);
  } catch (error: unknown) {
    at.reporter.report(error, { action: 'switch the workspace' });
    return false;
  }
  if (url === null) at.reload();
  else at.go(url);
  return true;
}

/** Go to the workspace the server opens: its address, else the start; its refusal rejects, and the page stays. */
async function goToOpened(at: Pick<Adding, 'go'>, opened: Promise<string | null>): Promise<void> {
  at.go((await opened) ?? START);
}

/** What a pick needs: opening a workspace at the server, going there, and where a failure goes. */
interface Picking extends Pick<Adding, 'reporter' | 'go'> {
  readonly source: Pick<WorkspaceSource, 'open'>;
}

/**
 * Open the workspace picked after signing in, at its address when it has one, else from the page's start.
 *
 * @remarks
 * The list of workspaces has an address of its own, so the page goes to its start and is never loaded where it is.
 * Rejects with the server's reason when it was not opened, which the list says; it is reported too.
 */
export async function pickWorkspace(at: Picking, id: string): Promise<void> {
  await goToOpened(
    at,
    reported(at.reporter, 'open the workspace picked', () => at.source.open(id)),
  );
}

/**
 * Make a workspace of the person's own as asked, then open it from its start, at its address when it has one.
 *
 * @remarks
 * Rejects with the server's reason when it was not made, which the steps say; any but an address not available is
 * reported too.
 */
export async function addWorkspace(at: Adding, asked: AskedWorkspace): Promise<void> {
  const taken = { kind: AddressTakenError, action: 'add a workspace' };
  await goToOpened(
    at,
    reportedUnless(at.reporter, taken, () => at.source.add(asked)),
  );
}

/** Whether a new workspace may have this address, as the steps ask; a question that fails is reported and rejects. */
export async function askAddress(at: Asking, address: string): Promise<{ readonly ok: boolean }> {
  return { ok: await reported(at.reporter, 'ask whether an address is free', () => at.source.isFree(address)) };
}

/** The workspaces the browser entered, or null once a failure to read them is reported. */
export function readWorkspaces(
  source: Pick<WorkspaceSource, 'list'>,
  reporter: ErrorReporter,
): Promise<readonly WorkspaceRow[] | null> {
  return orReported(() => source.list(), reporter, { action: 'read the workspaces' });
}

/** The id of the workspace open among these; undefined when none is. */
function openIn(rows: readonly WorkspaceRow[]): string | undefined {
  return rows.find((row) => row.current)?.id;
}

/** Whether the workspaces were read and none of them is open. */
export function isNoneOpen(rows: readonly WorkspaceRow[] | null): rows is readonly WorkspaceRow[] {
  return rows !== null && openIn(rows) === undefined;
}

/**
 * Whether the person picks before the plan opens: none of their workspaces, as read, is open, and there are several or
 * an invitation waits.
 */
export function mustPick(rows: readonly WorkspaceRow[] | null, invitations: readonly WaitingInvitation[]): boolean {
  return isNoneOpen(rows) && (rows.length > 1 || invitations.length > 0);
}

/**
 * The person's own workspace among these, to go back to: the one open, else the first they can go to; null for none.
 */
export function ownIn(rows: readonly WorkspaceRow[] | null): WorkspaceRow | null {
  const live = rows?.filter((row) => !row.expired) ?? [];
  return live.find((row) => row.current) ?? live.find((row) => row.url !== null) ?? null;
}

/**
 * What follows each workspace's own part of its address (`.vikha.local`); null when the copy gives its workspaces none.
 */
export function endingOf(rows: readonly WorkspaceRow[] | null): string | null {
  const url = rows?.find((row) => row.url !== null)?.url ?? null;
  if (url === null) return null;
  const { host } = new URL(url);
  return host.slice(host.indexOf('.'));
}

/** The workspaces entered as the page shows them: as it opened, then as last read again. */
export class EnteredWorkspaces {
  readonly #source: Pick<WorkspaceSource, 'list'>;
  #rows: readonly WorkspaceRow[] | null;

  /** Over the rows the page opened with; null when they were not read. */
  constructor(source: Pick<WorkspaceSource, 'list'>, rows: readonly WorkspaceRow[] | null) {
    this.#source = source;
    this.#rows = rows;
  }

  /** The rows to show; null when they were not read. */
  rows(): readonly WorkspaceRow[] | null {
    return this.#rows;
  }

  /**
   * Read the workspaces again: whether another is open than the page's, and what takes the rows up.
   *
   * @remarks
   * A page opened without them asks nothing and stays where it is.
   */
  async again(): Promise<{ readonly isElsewhere: boolean; readonly take: () => void }> {
    if (this.#rows === null) return { isElsewhere: false, take: () => undefined };
    const rows = await this.#source.list();
    return {
      isElsewhere: openIn(rows) !== openIn(this.#rows),
      take: () => {
        this.#rows = rows;
      },
    };
  }
}
