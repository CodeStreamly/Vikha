// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher (#245): every workspace this browser entered, opening another, and making a new one.
 *
 * @remarks
 * The server keeps which workspace is open (a cookie), so a switch or an add reloads the page: everything it shows is
 * read again from the workspace opened, nothing of the one before is kept, and a later reload opens it again. Where the
 * copy gives its workspaces addresses (#385) the page goes to the one opened instead, since an address shows its own
 * workspace whatever is opened from it.
 */
import type { AccessRole } from '@vikha/domain';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/**
 * One workspace the browser entered: its id and name, the account's address it is entered with (null: by name), the person's role there (null when the sign-in ran out), whether it is the one open, and whether its
 * sign-in ran out.
 */
export interface WorkspaceRow {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: AccessRole | null;
  readonly current: boolean;
  readonly expired: boolean;
}

/** The server's workspace switcher (`GET` and `POST /api/workspaces`, `PUT /api/session`). */
export interface WorkspaceSource {
  /** Every workspace the browser entered; rejects when the server cannot be reached or answers something else. */
  list(): Promise<readonly WorkspaceRow[]>;
  /** Open this workspace, its address when it has one to open at; rejects when the server refuses, a workspace no sign-in of this browser belongs to too. */
  open(id: string): Promise<string | null>;
  /** Make an empty workspace with this name, owned by the person, and open it as `open` does; rejects when refused. */
  add(name: string): Promise<string | null>;
}

/** The page's start: what the address it is at holds (a view, a window open) is of the workspace before. */
const START = '/';

/** What a switch or an add needs: the server, where a refusal goes, and the page loaded again onto the workspace opened. */
export interface Switching {
  readonly source: WorkspaceSource;
  readonly reporter: ErrorReporter;
  readonly reload: () => void;
  /** Go to a workspace's own address, or to the page's start. */
  readonly go: (url: string) => void;
}

/** Open another workspace, then go to its address, or reload the page onto it when it has none; false when the server refused and the page stays. */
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

/**
 * Make a new empty workspace of the person's own under this name, then open it from its start, at its address when it has one.
 *
 * @remarks
 * Rejects with the server's reason when it was not made, reported too: the window that asked the name says it (#358).
 */
export async function addWorkspace(at: Switching, name: string): Promise<void> {
  const url = await at.source.add(name).catch((error: unknown) => {
    at.reporter.report(error, { action: 'add a workspace' });
    throw error;
  });
  at.go(url ?? START);
}

/** The workspaces the browser entered, or null once a failure to read them is reported. */
export function readWorkspaces(
  source: WorkspaceSource,
  reporter: ErrorReporter,
): Promise<readonly WorkspaceRow[] | null> {
  return orReported(() => source.list(), reporter, { action: 'read the workspaces' });
}

/** The id of the workspace open among these; undefined when none is. */
function openIn(rows: readonly WorkspaceRow[]): string | undefined {
  return rows.find((row) => row.current)?.id;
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
