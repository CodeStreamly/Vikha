// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspaces of this browser as an open page shows them, read again as others change them. */
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';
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

  /** Take up whether the workspace open is the copy's last, as its delete said. */
  keepLast(last: boolean): void {
    this.#rows = this.#rows?.map((row) => (row.current ? { ...row, last } : row)) ?? null;
  }
}

/** Where a failure to read them goes, and the draw that shows them. */
interface Showing {
  readonly reporter: ErrorReporter;
  readonly redraw: () => void;
}

/**
 * Read the workspaces again and show them at once, also over an open window.
 *
 * @remarks
 * What is shown stays when they cannot be read, which is reported, and when another workspace is open by then: the page
 * is of the one it opened with.
 */
export async function showAgain(entered: EnteredWorkspaces, { reporter, redraw }: Showing): Promise<void> {
  const again = await orReported(() => entered.again(), reporter, { action: 'read the workspaces' });
  if (again === null || again.isElsewhere) return;
  again.take();
  redraw();
}
