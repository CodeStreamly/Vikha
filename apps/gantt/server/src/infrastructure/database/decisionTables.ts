// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of what people decided about the problems, each only ever added to, of the statuses, types and priorities a
 * workspace's tasks have, and of the tasks kept in Vikha: each with its keys, its links, its history and what was said on
 * it; and of the number of the last change of all that.
 */
import type { LinkSide, PriorityColor, WorkLevel, WorkMeaning } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';
import type { CardTables } from './cardTables.ts';
import type { TimeOffTables } from './timeOffTables.ts';
import type { ChangingColumns, OwnedColumns, ProjectTables } from './updateTables.ts';

/** A decision: its place among all, who, when, in words and why. */
interface DecisionColumns {
  id: Generated<string>;
  /** Later decisions have higher places. */
  place: Generated<string>;
  /** The workspace the row belongs to. */
  workspace_id: string;
  at: string;
  by_person: string;
  summary: string;
  comment: string;
  created_at: Generated<string>;
}

/** The checks switched off, on again or kept; no project is the whole workspace. */
interface ProblemChecksTable extends DecisionColumns {
  rule: string;
  project: string | null;
  action: string;
}

/** The problems said not to be ones, with the facts each rested on, or taken back. */
interface ProblemDismissalsTable extends DecisionColumns {
  problem: string;
  rule: string;
  project: string | null;
  facts: string;
  action: string;
}

/** The marks set on tasks or taken off them. */
interface ItemMarksTable extends DecisionColumns {
  item: string;
  mark: string;
  is_on: boolean;
}

/** What a status, a type and a priority have in common: the place in its list, the word or the name. */
interface ListedColumns extends ChangingColumns {
  position: number;
  /** The word one the workspace started with is known by; null for one it added. */
  word: string | null;
  name: string | null;
  /** Whether the example the workspace started from added it and nobody changed it since. */
  is_example: Generated<boolean>;
}

/** One status. */
interface TaskStatusesTable extends ListedColumns {
  means: WorkMeaning;
}

/** One type. */
interface TaskTypesTable extends ListedColumns {
  level: WorkLevel;
  takes_every_status: boolean;
}

/** One status a type goes through. */
interface TaskTypeStatusesTable extends OwnedColumns {
  task_type_id: string;
  task_status_id: string;
}

/** One priority of a workspace that changed the starting ones. */
interface TaskPrioritiesTable extends ListedColumns {
  color: PriorityColor;
  note: string | null;
  is_first: boolean;
}

/** One priority a project works with, by the id it is known by. */
interface ProjectPrioritiesTable extends OwnedColumns {
  project: string;
  priority: string;
  is_first: boolean;
  note: string | null;
}

/** The tables of the statuses, types and priorities, by name. */
interface WorkTables {
  task_priorities: TaskPrioritiesTable;
  project_priorities: ProjectPrioritiesTable;
  task_statuses: TaskStatusesTable;
  task_types: TaskTypesTable;
  task_type_statuses: TaskTypeStatusesTable;
}

/** A number of hours: text as the database gives it, a number as it is written. */
type Hours = ColumnType<string | null, number | null, number | null>;

/** The days and the hours of a task. */
interface TaskTimeColumns {
  starts_on: string | null;
  due_on: string | null;
  not_before: string | null;
  not_after: string | null;
  estimate: Hours;
  estimated_on: string | null;
  remaining: Hours;
  /** The day a person said its work began; null where it is counted. */
  began_on: string | null;
  closed_on: string | null;
}

/** One task, as it is now. */
interface TasksTable extends ChangingColumns, TaskTimeColumns {
  /** Never empty: a task of no project is refused before it is written, and by the database after that. */
  project: ColumnType<string, string | null, string>;
  task_type_id: string;
  task_status_id: string;
  parent_id: string | null;
  title: string;
  blocked_note: string | null;
  /** Null for one nobody chose, a task saved before there were any too, and on a level that has none. */
  priority: string | null;
  /** Never an empty list: null for none. */
  labels: string[] | null;
  assignee: string | null;
  answers_for: string | null;
  with_ai: boolean;
  description: string | null;
  criteria: string[] | null;
  repo: string | null;
  components: string[] | null;
  agents_off_by: string | null;
  agents_off_at: string | null;
  made_by: string;
  made_at: string;
  made_comment: string | null;
  made_agent: string | null;
  asked_as: string | null;
  changed_at: string;
}

/** One key a task has or had. */
interface TaskKeysTable extends OwnedColumns {
  task_id: string;
  task_key: string;
  is_present: boolean;
}

/** One start of the keys of a workspace's own tasks, and how far its numbers went. */
interface TaskNumbersTable extends ChangingColumns {
  prefix: string;
  next_number: Generated<number>;
  is_shared: Generated<boolean>;
}

/** One task that waited for a task kept in Vikha, as links were kept before; written no more. */
interface TaskLinksTable extends OwnedColumns {
  task_id: string;
  blocks_key: string;
  position: number;
}

/** The ends of a link: each the id of a task kept in Vikha or the key of a tracker's, never both. */
type EndColumn = 'from_task_id' | 'from_key' | 'to_task_id' | 'to_key';

/** Who made a link and who took it away, and when: null where nobody said, the last three while the link is there. */
type MadeColumn = `${'made' | 'removed'}_${'by' | 'agent' | 'at'}`;

/** One link between two tasks. */
interface KeptLinksTable extends ChangingColumns, Record<EndColumn | MadeColumn, string | null> {
  /** Later links have higher places. */
  place: Generated<string>;
  kind: string;
}

/** What a line of a task's history and a comment on it both keep. */
interface SaidColumns extends OwnedColumns {
  /** Later ones have higher places. */
  place: Generated<string>;
  task_id: string;
  agent: string | null;
  at: string;
}

/** One field of a task changed, or a link of it, which alone fills the last five. */
interface TaskLogTable extends SaidColumns {
  field: string;
  was: ColumnType<unknown, string>;
  becomes: ColumnType<unknown, string>;
  was_means: WorkMeaning | null;
  becomes_means: WorkMeaning | null;
  by_person: string | null;
  comment: string | null;
  link_id: string | null;
  link_kind: string | null;
  /** What the kind was called that day; null for one Vikha brings. */
  link_name: string | null;
  link_side: LinkSide | null;
  /** Where the other task stood last, as JSON. */
  stood: ColumnType<unknown, string | null>;
}

/** One comment on a task. */
interface TaskCommentsTable extends SaidColumns {
  thread_id: string | null;
  said: string;
  by_person: string;
}

/** The tables of the tasks kept in Vikha, by name. */
export interface TaskTables {
  tasks: TasksTable;
  task_keys: TaskKeysTable;
  task_numbers: TaskNumbersTable;
  task_links: TaskLinksTable;
  kept_links: KeptLinksTable;
  task_log: TaskLogTable;
  task_comments: TaskCommentsTable;
}

/** The number of the last change made in a workspace. */
interface WorkspaceChangesTable extends ChangingColumns {
  /** A bigint, as text; 0 while no change was made. */
  change_number: Generated<string>;
}

/**
 * The tables of the projects, the time off, the people, what was decided about problems, the tasks' statuses, types and
 * priorities and the tasks kept in Vikha, and the number of their last change, by name.
 */
export interface PlanTables extends ProjectTables, TimeOffTables, CardTables, WorkTables, TaskTables {
  problem_checks: ProblemChecksTable;
  problem_dismissals: ProblemDismissalsTable;
  item_marks: ItemMarksTable;
  workspace_changes: WorkspaceChangesTable;
}
