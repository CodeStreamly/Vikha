// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The file a workspace or one of its projects is exported to and imported from: one shape for the server that writes
 * and reads it and for every surface that shows what is in it.
 *
 * @remarks
 * What the person exporting may not see is null, never an empty list, so an import tells «none» from «not given».
 * No token, key, sign-in, invitation or right is ever a part of it. A field added to a record it holds is no part of
 * the file until it is named by the server's reader too (`server/src/interface/exportFile.ts`), and one that a reader
 * of this version could not do without makes a new version.
 */
import type { WorkspaceHolidays } from './holidays.ts';
import type { GanttCost } from './cost.ts';
import type { GanttFinance, GanttItem, GanttPayment, GanttPerson, IsoDate, UnplacedPayment, Worklog } from './plan.ts';
import type { PlannedLinks } from './links.ts';
import type { GanttProject } from './project.ts';
import type { TimeOffEntry } from './timeOff.ts';
import type { PlannedWork } from './work.ts';
import type { WorkspaceAi, WorkspaceAutomation, WorkspaceTracker } from './workspace.ts';

/**
 * A person of the plan; the email is null when none is known or the person exporting may not see the people.
 *
 * @remarks
 * That somebody came by name alone, or chose their own name, is told in one answer to one viewer, so no file says it.
 */
interface ExportedPerson extends Omit<GanttPerson, 'picture' | 'named' | 'nameOnly'> {
  email: string | null;
}

/**
 * A project and what it is called: its short code (null: none) and the names it had, each with the day it stopped; one
 * kept in Vikha alone says so, with its days and the priorities it chose.
 */
interface ExportedProject extends Pick<
  GanttProject,
  'id' | 'name' | 'priority' | 'priorities' | 'team' | 'own' | 'start' | 'deadline'
> {
  code: string | null;
  formerNames: { name: string; until: IsoDate | null }[];
}

/**
 * The work: the projects with their tasks, the links between them and the hours, the tasks' statuses, types and
 * priorities, the people and their days away.
 *
 * @remarks
 * A file written before a workspace kept its own statuses and types, its own priorities or links has none of them.
 */
interface ExportedPlan extends PlannedWork, PlannedLinks {
  /** When the tasks were read from their source, in the team's time; empty before the first reading. */
  asOf: string;
  /** The address a task's key is appended to; empty when there is none. */
  taskUrlBase: string;
  people: ExportedPerson[];
  timeOff: TimeOffEntry[];
  projects: ExportedProject[];
  items: GanttItem[];
  worklogs: Worklog[];
}

/** The money: the payments with what was received, those off the chart, the procurements and the planning rates. */
export interface ExportedMoney {
  /** The planning rates; null while the file holds no payment and there is no rate beyond the dollar's own. */
  finance: Pick<GanttFinance, 'reporting' | 'rates' | 'paidShare'> | null;
  payments: GanttPayment[];
  unplaced: UnplacedPayment[];
  costs: GanttCost[];
}

/** The workspace's settings that carry over: how its tracker is read, never its account or its token. */
export interface ExportedSettings {
  /** Its `project` is the one a reader that knows only one is given (`oneProject`). */
  tracker: Pick<WorkspaceTracker, 'site' | 'projects' | 'prioritiesPage' | 'fields' | 'statuses'> & { project: string };
  ai: WorkspaceAi | null;
  automations: readonly WorkspaceAutomation[];
  holidays: WorkspaceHolidays;
}

/** The exported file. */
export interface WorkspaceExport {
  format: 'vikha-export';
  /** The version of this shape. */
  version: 1;
  /** The version of Vikha that wrote it. */
  madeBy: string;
  /** When it was written, to the minute in the workspace's time zone. */
  madeAt: string;
  /** The project it is of; null: the whole workspace. */
  project: string | null;
  workspace: { name: string; timezone: string };
  plan: ExportedPlan;
  /** Null when the person exporting may not see the money. */
  money: ExportedMoney | null;
  /** Null in a project's file, and when the person exporting may not see the settings or every project. */
  settings: ExportedSettings | null;
}
