// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A project of the plan as the server sends it: what it is called, the names it had, and who changed that and why.
 */
import type { Change, LogEntry } from './history.ts';
import type { PriorityChoice } from './priorities.ts';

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

/** When a project kept in Vikha alone starts and is due, each `YYYY-MM-DD`; the deadline null when it has none. */
export interface ProjectDays {
  start: string;
  deadline: string | null;
}

/** What a project was before a change: what it was called and, for one kept in Vikha alone, its days. */
export interface ProjectBefore extends ProjectNaming, Partial<ProjectDays> {}

/**
 * What a person does to a project: makes one in Vikha alone, changes what it is called (and an own one's days), or puts
 * back what it was before a line of its history.
 */
export type ProjectAction = 'project.add' | 'project.edit' | 'project.restore';

/** What the page sends with a change of a project. */
export type ProjectChange = Change<ProjectAction>;

/**
 * A line of a project's history: what it was before it, and its place in the history to go back before; the line that
 * made the project has nothing before it.
 */
export interface ProjectLogEntry extends LogEntry<ProjectAction> {
  before?: ProjectBefore & { step: number };
}

/** The project of the workspace's tracker one of the plan takes its tasks from: its key there and its name there. */
export interface TrackerProject {
  key: string;
  name: string;
}

/** A project of the plan; `start` and `deadline` are there for one kept in Vikha alone. */
export interface GanttProject extends Partial<ProjectDays> {
  /** Stays when the project is renamed, in the tracker that names it or in Vikha. */
  id: string;
  name: string;
  priority: number;
  team: string[];
  /** Kept in Vikha alone, with no project of a tracker behind it; absent for any other. */
  own?: true;
  /** The tracker's project behind it; absent for one kept in Vikha, and until a pull names the tracker's. */
  trackerProject?: TrackerProject;
  /** Its short code; absent when it has none. */
  code?: string;
  /** The names it had, the last to stop at the end; absent when it had none. */
  formerNames?: FormerName[];
  /** Who changed what it is called in Vikha, oldest first; absent when nobody did, or the reader may not see it. */
  log?: ProjectLogEntry[];
  /** Which of the workspace's priorities it works with; absent for all of them, for a client and on a tracker's. */
  priorities?: PriorityChoice;
  /** Whether its client pays for it, told to a reader who is sent no payments; absent when the payments say it. */
  paid?: boolean;
}
