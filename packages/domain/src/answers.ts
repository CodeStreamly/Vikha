// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the tasks of a status, a type or a priority get once it goes, as the page sends it with the removal. */

/** What one task gets in place of the entry that goes. */
export interface TaskAnswer {
  /** The id of the entry it gets. */
  readonly to: string;
  /** The id of its status where its new type has not its own; absent: the nearest to its own in what it means. */
  readonly state?: string;
}

/** The tasks a person was shown before an entry goes; neither is said where nothing had it, or nobody was shown them. */
export interface TasksShown {
  /** Those with an answer of their own, by the key they were shown under; any other gets the one for all. */
  readonly each?: Readonly<Record<string, TaskAnswer>>;
  /** The keys of all of them. */
  readonly seen?: readonly string[];
}
