// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where the statuses and types of a workspace's tasks are kept; `ports.ts` hands it on. */
import type { WorkLists } from '@vikha/domain';
import type { WorkChanged } from '../domain/changingWork.ts';
import type { HistoryLine } from './agentKeyPorts.ts';

/** Makes one change to the lists held at that moment; the id is a new one, for an entry the change adds. */
export type WorkChanging = (held: WorkLists, id: string) => WorkChanged;

/** Who makes a change and why, and whether it is the example's own: what that adds goes when the example is deleted. */
export interface WorkReason extends Omit<HistoryLine, 'summary'> {
  readonly isExample?: boolean;
}

/** The statuses and types of one workspace's tasks. */
export interface WorkStore {
  /** The lists as they are kept now. */
  read(): Promise<WorkLists>;
  /**
   * Keep what the change makes of the lists held now, with its line in the workspace's history; the lists after it.
   *
   * @remarks
   * Two changes of one workspace's lists take turns, so the second is made to what the first kept. What the change
   * throws goes on, and nothing is kept; nothing is kept of one that makes no difference either. An entry the example
   * added is a person's from their first change of it.
   */
  change(change: WorkChanging, why: WorkReason): Promise<WorkLists>;
}
