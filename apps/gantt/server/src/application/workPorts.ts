// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where the statuses, types and priorities of a workspace's tasks are kept; `ports.ts` hands it on. */
import type { WorkLists } from '@vikha/domain';
import type { PrioritiesChanged, PrioritiesHeld } from '../domain/changingPriorities.ts';
import type { WorkChanged } from '../domain/changingWork.ts';
import type { KeptWork } from '../domain/keptWork.ts';
import type { ChangeMade } from '../domain/taskLines.ts';
import type { HistoryLine } from './agentKeyPorts.ts';

/** Makes one change to the lists held at that moment; the id is a new one, for an entry the change adds. */
export type WorkChanging = (held: WorkLists, id: string) => WorkChanged;

/**
 * Makes one change to the priorities, or to what a project chose of them, held at that moment, over every task kept in
 * Vikha; the id is a new one, for a priority the change adds.
 */
export type PriorityChanging = (held: PrioritiesHeld, id: string) => PrioritiesChanged;

/** Who makes a change and why, and whether it is the example's own: what that adds goes when the example is deleted. */
export interface WorkReason extends Omit<HistoryLine, 'summary'> {
  /** Who moves the tasks that stood in what a change removes, and when, as their own histories say it. */
  readonly moving: Omit<ChangeMade, 'comment'>;
  readonly isExample?: boolean;
}

/** The statuses, types and priorities of one workspace's tasks, and which priorities each project chose. */
export interface WorkStore {
  /** The lists as they are kept now. */
  read(): Promise<KeptWork>;
  /**
   * Keep what the change makes of the lists held now, with its line in the workspace's history; the lists after it.
   *
   * @remarks
   * Two changes of one workspace's lists take turns, so the second is made to what the first kept. What the change
   * throws goes on, and nothing is kept; nothing is kept of one that makes no difference either. An entry the example
   * added is a person's from their first change of it.
   *
   * The tasks kept in Vikha that stood in what it removes go where the change says, each with a line of its history, in
   * the same transaction.
   *
   * @throws TasksLeftError with how many there are when it says nowhere.
   */
  change(change: WorkChanging, why: WorkReason): Promise<KeptWork>;
  /**
   * Keep what the change makes of the priorities held now, in turn with every other change of the lists and with its line
   * in the workspace's history; the lists after it.
   *
   * @remarks
   * The tasks it gives another priority are kept with it, each with a line of its own history. Where a new task gets
   * another priority from then on, a task nobody chose one for keeps the one it was shown with, with no line: it is
   * shown as it was.
   */
  rank(change: PriorityChanging, why: WorkReason): Promise<KeptWork>;
}
