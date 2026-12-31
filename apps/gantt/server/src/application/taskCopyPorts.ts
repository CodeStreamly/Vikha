// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy of a workspace's tracker tasks that outlives the machine they were pulled on (#235).
 *
 * @remarks
 * Pulls that change the tasks are numbered from 1, so another machine that has the tasks up to one of them asks only for
 * what came after. One that leaves them as they were, failed or not, has no number: it is only told how it went.
 */
import type { PullFailure } from '@vikha/domain';
import type { TrackerRead } from '../domain/trackerRead.ts';

/** A task as the tracker sent it, in JSON, by its key. */
export interface CopiedTask {
  readonly key: string;
  readonly body: string;
}

/** How a pull that was not failed went: when it was, and whether it read only a part of the projects chosen. */
export interface PullDone {
  readonly asOf: string;
  readonly isPart: boolean;
}

/** The last pull kept: its number, 0 while none left a task or a state; how the last one done went; why those since failed. */
export interface PullKept extends PullDone {
  readonly pull: number;
  readonly failure: PullFailure | null;
}

/** What the tasks are after a pull: the key of every one, and the source's own state of them in JSON. */
interface PullLeft {
  readonly keys: readonly string[];
  readonly state: string;
}

/** The last pull kept with what it left. */
export type PullFound = PullKept & PullLeft;

/** What a pull was made over, by its number, and what the workspace read its tracker for when it began. */
export interface PullMade {
  readonly before: number;
  readonly readFor: TrackerRead;
}

/** A pull to keep: the tasks it brought by their keys, each one's text asked for only when its turn comes. */
export interface PullBrought extends PullMade, PullDone, PullLeft {
  readonly brought: readonly string[];
  readonly bodyOf: (key: string) => string;
}

/** A pull that left the tasks as they were: how it went, or why it failed. */
export interface PullTold extends PullMade {
  readonly went: PullDone | { readonly failure: PullFailure };
}

/** Why a pull was not kept: `behind`, another was kept since the one it was made over; `elsewhere`, the workspace reads its tracker for something else by now. */
export type NotKept = 'behind' | 'elsewhere';

/** What is done with the tasks of the pulls after one, some at a time as they come, and what is made of them all. */
export interface Taking<T> {
  take(tasks: readonly CopiedTask[]): void;
  done(): T;
}

/** The tasks a workspace pulled, kept for every machine that serves it. */
export interface TaskCopies {
  /** The last pull kept, without what it left; null before the first. */
  last(): Promise<PullKept | null>;
  /**
   * What the pulls after this one left, as of one moment; after 0, everything.
   *
   * @remarks
   * `begin` is told what the last of them left, before any task.
   *
   * @throws an Error when no pull was kept.
   */
  after<T>(pull: number, begin: (found: PullFound) => Taking<T>): Promise<T>;
  /** Keep the pull as the next one, and tell its number; nothing of it is kept when it tells why not. */
  keep(pull: PullBrought): Promise<number | NotKept>;
  /** Keep how a pull that left the tasks as they were went, unless it would not have been kept itself. */
  tell(pull: PullTold): Promise<void>;
}
