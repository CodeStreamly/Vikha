// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspaces of this browser as an open page shows them, read again as others change them. */
import { openIn, type WorkspaceRow, type WorkspaceSource } from './workspaces.ts';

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

  /**
   * Whether the workspace the page is of is the copy's last, as the server lists it now; what the page shows stays.
   *
   * @throws an Error when another workspace is open by then, of which nothing may be said here.
   */
  async isLast(): Promise<boolean> {
    const rows = await this.#source.list();
    const open = rows.find((row) => row.current);
    if (open === undefined || (this.#rows !== null && open.id !== openIn(this.#rows))) {
      throw new Error('The workspace this page shows is not the one open');
    }
    return open.last === true;
  }
}
