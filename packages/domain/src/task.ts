// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A task kept in Vikha: what its form holds, what a person asks when making, changing or commenting on one, and what
 * the plan says of it beside what it says of any task.
 *
 * @remarks
 * A task names its type, its status and its priority by their ids in the workspace's lists (`work.ts`,
 * `priorities.ts`), never by a word. What a
 * milestone over it is, is not kept: it is the nearest task over it up the chain of parents.
 */
import type { IsoDate } from './days.ts';
import type { LinkStood, LinkTold } from './links.ts';
import type { WorkMeaning } from './work.ts';

/** What the form of a task kept in Vikha holds: the whole of what a person says of one. */
export interface TaskDraft {
  title: string;
  /** The id of its project, one made in Vikha. */
  project: string | null;
  /** The id of its type. */
  kind: string;
  /** The id of its status. */
  state: string;
  /** The key of the task it stands under. */
  parent: string | null;
  /** What blocks it, kept while its status means blocked; null when nothing is said. */
  blockedNote: string | null;
  /** The id of its priority; kept on the level of a task only, where nobody's choice is the one its project gives. */
  priority: string | null;
  /** The words it is found by, one set for the whole workspace; kept on the level of a task only, null for none. */
  labels: string[] | null;
  assignee: string | null;
  /** Who answers for it; kept on the level over the tasks only. */
  owner: string | null;
  start: IsoDate | null;
  due: IsoDate | null;
  /** The earliest day it may start. */
  notBefore: IsoDate | null;
  /** The latest day it may finish. */
  notAfter: IsoDate | null;
  /** Hours; kept on the level under a task only, and fixed once the work starts with it. */
  estimate: number | null;
  /** Hours left; kept on the level under a task only. */
  remaining: number | null;
  /** Done with AI; null for not said. */
  ai: true | null;
  description: string | null;
  /** The acceptance criteria, one each; kept on the level of a task only, as the three fields after it. */
  criteria: string[] | null;
  repo: string | null;
  components: string[] | null;
  /** False: not for coding agents. */
  agents: false | null;
}

/** A field of a task's form. */
export type TaskField = keyof TaskDraft;

/**
 * The two days of a task's work that were, not those planned: Vikha counts both, and a person may say either.
 *
 * @remarks
 * They are no part of the form a task is made with: neither has happened to a task being made.
 */
export interface WorkDays {
  /** The day its work began, whoever reads it; null while it has not begun, or no day of it is known. */
  began: IsoDate | null;
  /** The day it was finished or cancelled; null while it is open. */
  closed: IsoDate | null;
}

/** A task to make: what it is called, where and what it is; a field left out is empty. */
export type NewTask = Pick<TaskDraft, 'title' | 'project' | 'kind' | 'state'> & Partial<TaskDraft>;

/** A task made, and why. */
export interface TaskAdding {
  readonly task: NewTask;
  readonly comment: string | null;
  /** The id whoever makes it gives this one making (a UUID): asked again with it, the task already made is the answer. */
  readonly id?: string | undefined;
}

/** A task changed: the fields that change, as they were read and as they are to be, and why. */
export interface TaskChanging {
  readonly was: Partial<TaskDraft & WorkDays>;
  /** A day of its work that is null goes back to the one Vikha counts. */
  readonly task: Partial<TaskDraft & WorkDays>;
  readonly comment: string | null;
}

/** What a person asks of the tasks kept in Vikha. */
export type TaskAsked = TaskAdding | TaskChanging;

/** A comment to add: its words, and any message of the thread it answers in. */
export interface CommentAdding {
  readonly text: string;
  readonly to?: string;
}

/**
 * A field as a task's history names it: its type and its status by the word the chart has for them, and the task over
 * it as `epic` for a task under a milestone, as `parent` for one under a task.
 *
 * @remarks
 * `blocks`, the keys of the tasks it blocks, is in lines of before links alone.
 */
export type TaskHistoryField =
  Exclude<TaskField, 'kind' | 'state'> | 'type' | 'status' | 'epic' | 'blocks' | keyof WorkDays;

/** A value of a field in a task's history: a status and a type by what they were called that day. */
export type TaskValue = string | number | boolean | string[] | null;

/** Who made a change of a task, for whom, when and why. */
interface TaskChangeBy {
  by: string | null;
  /** The agent that made it for that person; absent when the person did. */
  agent?: string;
  comment?: string | null;
}

/** One change of an item's start or due day, in its source's history or in Vikha's. */
export interface DateChange extends TaskChangeBy {
  field: 'start' | 'due';
  from: IsoDate | null;
  to: IsoDate | null;
  /** The day in a source's history, the minute in Vikha's. */
  at: string | null;
}

/** One change of any other field of a task kept in Vikha. */
export interface FieldChange extends TaskChangeBy {
  field: Exclude<TaskHistoryField, 'start' | 'due'>;
  from: TaskValue;
  to: TaskValue;
  at: string;
  /** What the statuses meant that day; on a change of the status only. */
  fromMeans?: WorkMeaning;
  toMeans?: WorkMeaning;
}

/** One link of a task kept in Vikha made or taken away; each of its two tasks has a line of its own. */
export interface LinkChange extends TaskChangeBy, LinkTold {
  at: string;
  /**
   * Where the other task stood last; null where it stood nowhere, absent where nothing says.
   *
   * @security whoever reads the plan - kept with the line to tell who may know of that task, and never sent
   */
  stood?: LinkStood | null;
}

/** One line of a task's history. */
export type TaskChange = DateChange | FieldChange | LinkChange;

/** A comment on a task, never changed afterwards. */
export interface ItemComment {
  id: string;
  at: string;
  by: string;
  /** The agent that wrote it for that person; absent when the person did. */
  agent?: string;
  text: string;
  /** The first message of the thread it answers in; absent when it starts one. */
  to?: string;
}

/** What the plan says of a task kept in Vikha beside what it says of any task; all absent on a tracker's. */
export interface KeptTask {
  /** The id of its type in the workspace's lists. */
  kind?: string;
  /** What the workspace calls its type; null for one it never renamed. */
  kindName?: string | null;
  /** The id of its status in the workspace's lists. */
  state?: string;
  /** What the workspace calls its status; null for one it never renamed. */
  statusName?: string | null;
  /** The column of the board a status that means one of these two stands in; null for any other. */
  column?: 'backlog' | 'waiting' | null;
  /** The id of its priority in the workspace's list; null on a level that has none. */
  priority?: string | null;
  /** What the workspace calls its priority; null for one it never renamed and on a level that has none. */
  priorityName?: string | null;
  description?: string | null;
  comments?: ItemComment[];
  owner?: string | null;
  notBefore?: IsoDate | null;
  notAfter?: IsoDate | null;
  /** The day the first estimate was given to work going already, or the work started with one; from then it is fixed. */
  estimateAt?: IsoDate | null;
  remaining?: number | null;
  ai?: true | null;
  criteria?: string[] | null;
  repo?: string | null;
  components?: string[] | null;
  agents?: false | null;
  /** Who said it is not for coding agents, and when; null when nobody did. */
  agentsBy?: { by: string | null; at: string } | null;
  /** Who made it, when and with what words, `agent` the one that did it for that person: where its history begins. */
  made?: { by: string | null; at: string; comment: string | null; agent?: string };
  /** Every key it had before, the first one first, the present one too once it came back to it; absent when it had none. */
  formerKeys?: string[];
}
