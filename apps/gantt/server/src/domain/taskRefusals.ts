// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Why a task kept in Vikha is not made or changed as asked: a field of its form with a kind the page has words for, or a
 * change sent over one somebody else made.
 */
import type { GanttItem, TaskField, TaskWrong, WorkDays } from '@vikha/domain';
import { ConflictError } from './conflict.ts';
import { FieldKindError } from './recording.ts';

/**
 * What is wrong with a field: what the form finds by itself, or what only the plan tells.
 *
 * @remarks
 * `gone`: the type, the status or the person is no more. `status`: tasks of the type do not go through the status.
 * `level`: a task of this level stands under no such task, has tasks under it that would not stand there, or has no such
 * field. `open`: a day it closed, said of one neither finished nor cancelled. `notBegun`: a day its work began, said of
 * one whose work has not. `future`: a day after today. `afterClosed`, `beforeBegan`: the two days the other way round.
 * `project`: the task over it is of another project; of the project, that its tasks are not kept in Vikha; of the
 * priority, that the project does not work with it. `parent`: a task under another moves with it only. `fixed`: the work
 * started with the estimate.
 */
type TaskRefusal =
  | TaskWrong
  | 'gone'
  | 'status'
  | 'level'
  | 'project'
  | 'parent'
  | 'fixed'
  | 'future'
  | 'open'
  | 'notBegun'
  | DaysCrossed;

/** The two days of the work the other way round, told at the one asked for. */
type DaysCrossed = 'afterClosed' | 'beforeBegan';

/** Each refusal in words, for whoever shows no words of their own for its kind. */
const REFUSED: Readonly<Record<TaskRefusal, string>> = {
  empty: 'It is required',
  beforeStart: 'The due day is before the start',
  beforeNotBefore: 'The latest finish is before the earliest start',
  number: 'It must be a number of hours, zero or more',
  self: 'A task cannot block itself',
  long: 'A label is at most 40 characters long',
  gone: 'It is no longer in this workspace: choose another',
  status: 'Tasks of this type do not go through this status',
  level: 'A task of this level cannot stand there: the task over it or the tasks under it do not allow it',
  project: 'The tasks of that project are kept elsewhere',
  parent: 'It stands under another task: move that one, or take it out first',
  fixed: 'The estimate is fixed since the work started with it: change what is left',
  future: 'This day has not come yet: say today or an earlier day',
  open: 'The task is still open: finish or cancel it first, then say the day it closed',
  notBegun: 'Its work has not begun: move it to a status of work first, then say the day it began',
  afterClosed: 'The work cannot begin after it closed: say an earlier day, or a later day it closed too',
  beforeBegan: 'The work cannot close before it began: say a later day, or an earlier day it began too',
};

/** The words where the kind says something else of the field than of any other. */
const REFUSED_OF: Readonly<Record<string, string>> = {
  'parent project': 'The task over it is in another project: choose one of the same project',
  'priority level': 'A milestone and a sub-task have no priority',
  'priority project': 'Its project does not work with this priority: choose another',
  'labels level': 'A milestone and a sub-task have no labels',
};

/** A status or a type removed while tasks stand in it, and nobody said where they go. */
export class TasksLeftError extends FieldKindError<'tasks'> {
  /** How many tasks stand in it. */
  readonly tasks: number;

  /** The refusal over this many tasks. */
  constructor(tasks: number) {
    super('to', 'tasks', `It has tasks (${String(tasks)}): say where they go`);
    this.tasks = tasks;
  }
}

/** A task refused for one field of its form; what is wrong as a kind, beside the words. */
export class TaskRefusedError extends FieldKindError<TaskRefusal> {
  /** The refusal of this kind, of this field of the form. */
  constructor(field: TaskField | keyof WorkDays, kind: TaskRefusal) {
    super(field, kind, REFUSED_OF[`${field} ${kind}`] ?? REFUSED[kind]);
  }
}

/** A change sent on a task that is no longer as it was read, with the task as it is now. */
export class TaskChangedError extends ConflictError {
  /** What the page knows the refusal by. */
  readonly kind = 'changed';
  readonly task: GanttItem;

  /** The refusal, with the task as the person asking may see it. */
  constructor(task: GanttItem) {
    super('This task changed since you opened it. Look at it again, then make your change.');
    this.task = task;
  }
}

/** What is asked is of a task or a project there is none of, or that the person asking does not see: said the same way. */
export class TaskUnseenError extends Error {
  /** The key or the id that was asked for. */
  readonly asked: string;

  /** Of this key or id. */
  constructor(asked: string) {
    super(`No task or project ${asked}`);
    this.asked = asked;
  }
}

/** A field a change sends is no longer as it was read. */
export class TaskMovedOnError extends Error {
  /** The key of the task. */
  readonly key: string;

  /** Of the task with this key. */
  constructor(key: string) {
    super(`The task ${key} changed since it was read`);
    this.key = key;
  }
}
