// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priorities a workspace's tasks have, which of them a project works with, and one change to either as the page asks
 * for it.
 *
 * @remarks
 * How important a priority is, is its place in the list, never its name, its colour or its id: what stands before the one
 * a new task gets is above the usual, and what stands first goes first.
 */

import type { TasksShown } from './answers.ts';

/** The colours a priority may have. */
export const PRIORITY_COLORS = ['red', 'amber', 'green', 'blue', 'grey'] as const;

/** The colour a priority is drawn in. */
export type PriorityColor = (typeof PRIORITY_COLORS)[number];

/** A priority of the workspace. */
export interface WorkPriority {
  id: string;
  /** What the workspace calls it; null for one it never renamed, which the page names in its reader's language. */
  name: string | null;
  color: PriorityColor;
  /** When to choose it, in the workspace's words; null when nobody said. */
  note: string | null;
}

/** The priorities of a workspace or of one of its projects, the most important first, and the id a new task gets. */
export interface WorkPriorities {
  priorities: WorkPriority[];
  priority: string;
}

/** Which of the workspace's priorities a project works with, in their order there, and what is its own of them. */
export interface PriorityChoice {
  ids: string[];
  /** The id its new tasks get, one of `ids`. */
  first: string;
  /** When to choose each in this project, by its id, where it says so in words of its own. */
  notes: Record<string, string>;
}

/** What a person says of a priority; `first` when a new task gets it from now on. */
export interface PriorityDraft extends Omit<WorkPriority, 'id'> {
  first?: true;
}

/** A priority added at the end of the list; the server gives it its id. */
export interface PriorityAdding {
  readonly action: 'priority.add';
  readonly entry: PriorityDraft;
}

/** A priority changed: as the page read it, and what it is to be. */
export interface PriorityEditing {
  readonly action: 'priority.edit';
  readonly was: WorkPriority;
  readonly entry: PriorityDraft;
}

/** The priorities put in another order: their ids as they are to stand, and as the page read them. */
export interface PriorityMoving {
  readonly action: 'priority.move';
  readonly order: readonly string[];
  readonly seen: readonly string[];
}

/** A priority removed: as the page read it, the id its tasks get, and how many of them the person was told. */
export interface PriorityRemoving extends TasksShown {
  readonly action: 'priority.remove';
  readonly was: WorkPriority;
  readonly to: string | null;
  readonly n: number;
}

/** One change to the workspace's priorities. */
export type PriorityAsked = PriorityAdding | PriorityEditing | PriorityMoving | PriorityRemoving;

/** What the tasks of a project get in place of a priority it works with no more, and how many the person was told. */
export interface PriorityMove extends TasksShown {
  readonly from: string;
  readonly to: string;
  readonly n: number;
}

/** A project's choice changed: as the page read it, what it is to be (null: all of them), and where its tasks go. */
export interface PriorityGiving {
  readonly action: 'priority.give';
  readonly seen: PriorityChoice | null;
  readonly priorities: PriorityChoice | null;
  readonly moves: readonly PriorityMove[];
}
