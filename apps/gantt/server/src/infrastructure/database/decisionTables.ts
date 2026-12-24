// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tables of what people decided about the problems, each only ever added to. */
import type { Generated } from 'kysely';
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

/** The tables of the projects and of what was decided about their problems, by name. */
export interface PlanTables extends ProjectTables {
  problem_checks: ProblemChecksTable;
  problem_dismissals: ProblemDismissalsTable;
  item_marks: ItemMarksTable;
}
