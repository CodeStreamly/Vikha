// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links between two tasks as Vikha keeps them: a record each with its kind, one taken away kept too, and the line a
 * history keeps of one.
 *
 * @remarks
 * A link names its tasks by the keys they have now: each is one kept in Vikha or one of a tracker's. What the tracker
 * itself keeps between its tasks is no record here.
 */
import type { LinkEnds, LinkStood, LinkTold } from '@vikha/domain';

/** The kind of a link whose first task waits for the end of the second: the one that holds it, or blocks it. */
export const START_AFTER_END = 'startAfterEnd';

/** One link, with who made it. */
export interface KeptLink extends LinkEnds {
  /** Never changes, also while the link is taken away and once it is put back. */
  readonly id: string;
  /** The person of the plan; null where nobody said. */
  readonly by: string | null;
  /** Null where nobody said. */
  readonly at: string | null;
  /** The agent that made it for that person; absent when the person did. */
  readonly agent?: string;
}

/** A link taken away: which, by whom and when. */
interface LinkRemoved {
  readonly id: string;
  readonly by: string | null;
  readonly at: string;
  /** The agent that did it for that person; absent when the person did. */
  readonly agent?: string;
}

/** What a change keeps of the links. */
export interface LinksWritten {
  readonly made: readonly KeptLink[];
  readonly removed: readonly LinkRemoved[];
  /** The ids of those put back as they were. */
  readonly back: readonly string[];
}

/** One line of a task's history about a link: this task's side of it, the other task, who changed it, when and why. */
export interface LinkLine extends Omit<LinkTold, 'link' | 'closed' | 'known'> {
  /** The id to put it back by. */
  readonly link: string;
  readonly by: string | null;
  readonly at: string;
  readonly agent?: string;
  readonly comment: string | null;
  /**
   * Where the other task stood when last known, by which the line is cut for its reader once that task is gone; null
   * where it stood nowhere.
   *
   * @security whoever reads the history - it is never sent
   */
  readonly stood: LinkStood | null;
}
