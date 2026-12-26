// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tables of what people decided about the problems, each only ever added to, of what they are known by, and of the
 * statuses and types a workspace's tasks have.
 */
import type { WorkLevel, WorkMeaning } from '@vikha/domain';
import type { ColumnType, Generated } from 'kysely';
import type { Picture } from '../../domain/profile.ts';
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

/** What one person chose to be known by in one workspace, by the address they sign in with. */
export interface ProfilesTable {
  /** The workspace the row belongs to. */
  workspace_id: string;
  email: string;
  name: string | null;
  picture_choice: ColumnType<'account' | 'none' | 'own', 'account' | 'none' | 'own' | undefined>;
  picture: Buffer | null;
  picture_type: Picture['type'] | null;
  picture_version: string | null;
  account_picture: string | null;
  created_at: Generated<string>;
  updated_at: string | null;
}

/** What a status and a type have in common: the place in its list, the word or the name. */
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

/** The tables of the statuses and types, by name. */
interface WorkTables {
  task_statuses: TaskStatusesTable;
  task_types: TaskTypesTable;
  task_type_statuses: TaskTypeStatusesTable;
}

/** The tables of the projects, the time off, the people's cards, what was decided about problems, what people are known by and the tasks' statuses and types, by name. */
export interface PlanTables extends ProjectTables, TimeOffTables, CardTables, WorkTables {
  problem_checks: ProblemChecksTable;
  problem_dismissals: ProblemDismissalsTable;
  item_marks: ItemMarksTable;
  profiles: ProfilesTable;
}
