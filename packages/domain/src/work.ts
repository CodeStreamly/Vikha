// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses a workspace's tasks stand in and the types they are of, as the page draws them and the server keeps
 * them, and one change to them as the page asks for it.
 *
 * @remarks
 * Both are the workspace's own data. The rules read what a status means and what level a type stands on, never which
 * entry it is: any entry can be renamed or removed, those every workspace starts with (`USUAL_WORK`) too.
 */
import type { TasksShown } from './answers.ts';
import type { WorkPriorities } from './priorities.ts';

/** What a status can mean, in the order the statuses are listed in. */
export const WORK_MEANINGS = [
  'backlog',
  'todo',
  'progress',
  'review',
  'waiting',
  'blocked',
  'done',
  'canceled',
] as const;

/** What a status means, whatever it is called. */
export type WorkMeaning = (typeof WORK_MEANINGS)[number];

/** The levels a type can stand on, in the order the types are listed in: over the tasks, a task, under a task. */
export const WORK_LEVELS = ['over', 'task', 'sub'] as const;

/** The level a type stands on, whatever it is called. */
export type WorkLevel = (typeof WORK_LEVELS)[number];

/** A status of the workspace. */
export interface WorkStatus {
  id: string;
  /** What the workspace calls it; null for one it never renamed, which the page names in its reader's language. */
  name: string | null;
  means: WorkMeaning;
}

/** A type of the workspace's tasks. */
export interface WorkType {
  id: string;
  /** What the workspace calls it; null for one it never renamed, which the page names in its reader's language. */
  name: string | null;
  level: WorkLevel;
  /** The ids of the statuses its tasks go through; null for every status of the workspace. */
  statuses: string[] | null;
}

/** The workspace's statuses and types, each in the order they are listed. */
export interface WorkLists {
  statuses: WorkStatus[];
  types: WorkType[];
}

/** The part of the plan that says what its tasks go through. */
export interface PlannedWork {
  /** The statuses and types of the workspace's tasks, and their priorities; without the last for a client. */
  work?: WorkLists & Partial<WorkPriorities>;
}

/** One status or one type, with the list it is of. */
export type WorkEntry =
  { readonly list: 'statuses'; readonly entry: WorkStatus } | { readonly list: 'types'; readonly entry: WorkType };

/** A status or a type added; the server gives it its id. */
export type WorkAdding =
  | { readonly action: 'work.add'; readonly list: 'statuses'; readonly entry: Omit<WorkStatus, 'id'> }
  | { readonly action: 'work.add'; readonly list: 'types'; readonly entry: Omit<WorkType, 'id'> };

/** A status or a type changed: as the page read it, and what it is to be; a type's level never changes. */
export type WorkEditing =
  | {
      readonly action: 'work.edit';
      readonly list: 'statuses';
      readonly was: WorkStatus;
      readonly entry: Omit<WorkStatus, 'id'>;
    }
  | {
      readonly action: 'work.edit';
      readonly list: 'types';
      readonly was: WorkType;
      readonly entry: Omit<WorkType, 'id' | 'level'>;
    };

/** A status or a type removed: as the page read it, and the id its tasks go to (null when it has none). */
export type WorkRemoving = TasksShown & { readonly action: 'work.remove'; readonly to: string | null } & (
    { readonly list: 'statuses'; readonly was: WorkStatus } | { readonly list: 'types'; readonly was: WorkType }
  );

/** One change to the workspace's statuses or types. */
export type WorkAsked = WorkAdding | WorkEditing | WorkRemoving;
