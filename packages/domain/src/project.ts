// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project of the plan as the server sends it: what it is called, the names it had, and who changed that and why.
 */
import type { Change, LogEntry } from './history.ts';

/** A name a project had, and the day it stopped; null when it was never the project's own (a client's name for it). */
export interface FormerName {
  name: string;
  until: string | null;
}

/** What a project is called: its name, its short code (null: none) and the names it had. */
export interface ProjectNaming {
  name: string;
  code: string | null;
  formerNames: FormerName[];
}

/** What a person does to what a project is called: changes it, or puts back what it was before a line of its history. */
export type ProjectAction = 'project.edit' | 'project.restore';

/** What the page sends with a change of what a project is called. */
export type ProjectChange = Change<ProjectAction>;

/** A line of a project's history: what it was called before it, and its place in the history to go back before. */
export interface ProjectLogEntry extends LogEntry<ProjectAction> {
  before: ProjectNaming & { step: number };
}

/** A project of the plan. */
export interface GanttProject {
  /** Stays when the project is renamed, in the tracker that names it or in Vikha. */
  id: string;
  name: string;
  priority: number;
  team: string[];
  /** Its short code; absent when it has none. */
  code?: string;
  /** The names it had, the last to stop at the end; absent when it had none. */
  formerNames?: FormerName[];
  /** Who changed what it is called in Vikha, oldest first; absent when nobody did, or the reader may not see it. */
  log?: ProjectLogEntry[];
  /** Whether its client pays for it, told to a reader who is sent no payments; absent when the payments say it. */
  paid?: boolean;
}
