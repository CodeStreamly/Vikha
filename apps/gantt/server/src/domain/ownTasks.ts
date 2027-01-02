// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha as they are held: each with its form as kept, what the server alone says of it, and, where the
 * plan is built, its history and its comments.
 */
import {
  hoursLeft,
  type IsoDate,
  type ItemComment,
  type LinkChange,
  type TaskChange,
  type TaskDraft,
  type WorkLists,
  type WorkStatus,
  type WorkType,
} from '@vikha/domain';
import type { KeptLink, LinkLine, LinksWritten } from './keptLinks.ts';
import type { KeptWork, RankedWork } from './keptWork.ts';
import { TaskRefusedError } from './taskRefusals.ts';

/** A task kept in Vikha, as it is now. */
export interface OwnTask {
  /** The key it is called by now. */
  readonly key: string;
  /** Every key it had before, the first one first, each still leading to it; the present one too once it came back to it. */
  readonly formerKeys: readonly string[];
  readonly draft: TaskDraft;
  /** The day from which its estimate changes no more. */
  readonly estimateAt: IsoDate | null;
  /** The day a person said its work began; null: it is counted from its history. */
  readonly beganSaid: IsoDate | null;
  /** The day its status came to mean finished or cancelled, or the one a person said it did; null while it is open. */
  readonly closed: IsoDate | null;
  /** Who said it is not for coding agents, and when. */
  readonly agentsBy: { readonly by: string | null; readonly at: string } | null;
  /** Who made it, when, what was said then, and the agent that made it for that person, if one did. */
  readonly made: { readonly by: string; readonly at: string; readonly comment: string | null; readonly agent?: string };
}

/** One line of a task's history as it is kept: a field of it changed, or a link of it. */
export type KeptLine = Exclude<TaskChange, LinkChange> | LinkLine;

/** A task with everything done to it and said on it, oldest first. */
export interface OwnTaskTold extends OwnTask {
  readonly history: readonly KeptLine[];
  readonly comments: readonly ItemComment[];
  /** When anything of it last changed or was said on it. */
  readonly changedAt: string;
}

/** The workspace's tasks kept in Vikha with their links and the lists they stand in, read at one moment. */
export interface OwnTasks {
  readonly tasks: readonly OwnTaskTold[];
  /** Every link there is, in the order they were made. */
  readonly links: readonly KeptLink[];
  readonly work: RankedWork;
}

/** What a change of the tasks is made to: every task and link, the lists, and the projects kept in Vikha. */
export interface TasksHeld {
  readonly tasks: readonly OwnTask[];
  /** Every link there is, in the order they were made. */
  readonly links: readonly KeptLink[];
  /** The link with this id that was taken away, as it was; undefined for one that is there, and for none. */
  readonly linkGone: (id: string) => KeptLink | undefined;
  readonly work: KeptWork;
  /** The key each project numbers its tasks by, by the project's id; null for one that has none. */
  readonly projects: ReadonlyMap<string, string | null>;
  /** Everything done to the task called by this key now, oldest first. */
  readonly historyOf: (key: string) => readonly KeptLine[];
}

/** One line of the history of the task with this key, made at a known minute. */
export interface TaskLine {
  readonly key: string;
  readonly change: KeptLine & { readonly at: string };
}

/**
 * What a change of the tasks keeps: the tasks new or changed, whole, the links changed, and the lines the histories get,
 * of a task that is not changed otherwise too.
 */
export interface TasksWritten {
  /** The key of the task the change is of. */
  readonly about: string;
  readonly tasks: readonly OwnTask[];
  readonly lines: readonly TaskLine[];
  /** Absent when no link changes. */
  readonly links?: LinksWritten;
}

/** The type and the status of a task. */
export interface Standing {
  readonly type: WorkType;
  readonly status: WorkStatus;
}

/**
 * The type and the status these ids name.
 *
 * @throws TaskRefusedError when either is no more.
 */
export function standingOf(work: WorkLists, { kind, state }: Pick<TaskDraft, 'kind' | 'state'>): Standing {
  const type = work.types.find(({ id }) => id === kind);
  if (type === undefined) throw new TaskRefusedError('kind', 'gone');
  const status = work.statuses.find(({ id }) => id === state);
  if (status === undefined) throw new TaskRefusedError('state', 'gone');
  return { type, status };
}

/** The task's form as a person is shown it: the hours left worked out while nobody said them. */
export function draftShown(
  { draft, estimateAt }: Pick<OwnTask, 'draft' | 'estimateAt'>,
  status: WorkStatus,
): TaskDraft {
  const { estimate, remaining } = draft;
  return { ...draft, remaining: hoursLeft({ estimate, remaining, estimateAt, means: status.means, spent: null }) };
}

/** The task called by this key now or before; none when no task ever was. */
export function taskCalled<Task extends OwnTask>(tasks: readonly Task[], key: string): Task | undefined {
  return tasks.find((task) => task.key === key || task.formerKeys.includes(key));
}

/** The tasks of a change that went to another project than they were held in; the change is of one project alone. */
export function goneElsewhere(held: TasksHeld, { tasks }: Pick<TasksWritten, 'tasks'>): readonly OwnTask[] {
  const before = new Map(held.tasks.map(({ key, draft }) => [key, draft.project]));
  return tasks.filter(({ key, draft }) => before.has(key) && before.get(key) !== draft.project);
}
