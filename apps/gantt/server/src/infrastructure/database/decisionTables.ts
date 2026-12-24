// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tables of what people decided about the problems, each only ever added to, and of what they are known by. */
import type { ColumnType, Generated } from 'kysely';
import type { Picture } from '../../domain/profile.ts';
import type { CardTables } from './cardTables.ts';
import type { TimeOffTables } from './timeOffTables.ts';
import type { ProjectTables } from './updateTables.ts';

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

/** The tables of the projects, the time off, the people's cards, what was decided about problems and what people are known by, by name. */
export interface PlanTables extends ProjectTables, TimeOffTables, CardTables {
  problem_checks: ProblemChecksTable;
  problem_dismissals: ProblemDismissalsTable;
  item_marks: ItemMarksTable;
  profiles: ProfilesTable;
}
