// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where the tasks kept in Vikha are; `ports.ts` hands it on. */
import type { OwnTask, OwnTasks, TasksHeld, TasksWritten } from '../domain/ownTasks.ts';

/** A comment to keep on a task: its words, by whom and when. */
export interface CommentSaid {
  /** A key the task has or had, as it was asked for. */
  readonly key: string;
  /** The task among those held, once whoever comments may. */
  readonly find: (held: TasksHeld) => OwnTask;
  readonly text: string;
  readonly by: string;
  readonly at: string;
  /** The id of the message it answers; a thread of its own starts without one, and where nobody knows it. */
  readonly to: string | undefined;
  /** The agent that writes it for that person; absent when the person does. */
  readonly agent?: string | undefined;
}

/** One making of a task. */
export interface TaskMaking {
  /** What the keys are to start with, asked for with the workspace's first task alone. */
  readonly prefix: () => Promise<string>;
  /** The task under this key, checked against the tasks held. */
  readonly make: (held: TasksHeld, key: string) => TasksWritten;
  /** The id the making was asked with; null when none was said, and then it is never taken for one before it. */
  readonly asked: string | null;
}

/** The tasks of one workspace that are kept in Vikha. */
export interface OwnTasksStore {
  /** Every task with its history and its comments, and the lists they stand in, read at one moment. */
  all(): Promise<OwnTasks>;
  /**
   * Keep the task `make` makes, under the workspace's next key; its key, or that of the task already made for the same
   * `asked`, with nothing kept again.
   *
   * @remarks
   * The key is taken in the save's own transaction, so a save that is refused gives it back, and of two made at once
   * neither gets the other's. What `prefix` says is kept for good.
   *
   * @throws what `make` throws, nothing kept.
   */
  make(making: TaskMaking): Promise<string>;
  /**
   * Keep what the change makes of the tasks held now, with the lines of their histories.
   *
   * @throws what the change throws, nothing kept.
   */
  change(change: (held: TasksHeld) => TasksWritten): Promise<TasksWritten>;
  /**
   * Keep the comment, never changed afterwards, on its task found among those held now; the key the task is called by.
   *
   * @throws TaskUnseenError when the workspace is no more; what `find` throws, nothing kept.
   */
  say(said: CommentSaid): Promise<string>;
}
