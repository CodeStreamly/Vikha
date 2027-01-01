// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priorities of a workspace's projects as last read from the page that ranks them.
 *
 * @remarks
 * Only the server that pulls the tasks reads the page, so what it read is kept for every server of the workspace: each
 * draws the projects in one order, one started since then too.
 */
import type { ErrorReporter, Moment, Priorities } from './ports.ts';

/** What was last read of the page, by any server. */
export interface RankingStore {
  /** Project name to priority, 10 first; none before the page was read. */
  read(): Promise<Readonly<Record<string, number>>>;
  /**
   * Keep them, as read at this moment, in seconds since the epoch, in place of those before, unless a later reading was
   * kept already; it is a change of the workspace only when they differ.
   */
  keep(ranks: Readonly<Record<string, number>>, moment: number): Promise<void>;
}

/** The page that ranks the projects, what is kept of it, what moment it is, and where a failure to read it is told. */
export interface RankingRead {
  readonly page: Priorities;
  readonly kept: RankingStore;
  readonly moment: Moment;
  readonly reporter: ErrorReporter;
}
