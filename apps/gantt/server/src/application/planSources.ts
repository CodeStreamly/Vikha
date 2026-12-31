// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the plan is built from, as the ports it is read through. */
import type { CalendarSources } from './calendarReading.ts';
import type { RecordSources } from './planRecords.ts';
import type {
  Clock,
  ErrorReporter,
  OwnTasksStore,
  Priorities,
  ProjectsStore,
  TaskSource,
  TeamSource,
} from './ports.ts';

/** The page that ranks the projects, and where a failure to read it is told. */
interface PrioritiesRead {
  readonly page: Priorities;
  readonly reporter: ErrorReporter;
}

/** Where the plan comes from: the tasks, the team, our database, the clock, and the sources it can do without. */
export interface PlanSources extends RecordSources {
  readonly tasks: TaskSource;
  /** The tasks kept in Vikha itself, drawn beside the source's; none in a copy that holds no workspace. */
  readonly ownTasks?: Pick<OwnTasksStore, 'all'> | null;
  readonly team: TeamSource;
  readonly clock: Clock;
  readonly priorities?: PrioritiesRead | null;
  /** The team's calendar and what is taken in from it. */
  readonly calendar?: CalendarSources | null;
  /** The projects known by their source's ids; without it a project is its name. */
  readonly projects?: ProjectsStore | null;
  readonly taskUrlBase?: string;
  /** The number of the last change saved in the workspace, by any server; absent where nothing else saves in it. */
  readonly lastChange?: () => Promise<number>;
  /** Tells whoever follows the workspace that its tasks were pulled again. */
  readonly tell?: () => Promise<void>;
}
