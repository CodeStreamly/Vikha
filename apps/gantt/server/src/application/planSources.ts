// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the plan is built from, as the ports it is read through. */
import type {
  Clock,
  CostsStore,
  PaymentsStore,
  Priorities,
  ProjectsStore,
  TaskSource,
  TeamSource,
  TimeOffCalendar,
} from './ports.ts';

/** Where the plan comes from: the tasks, the team, our database, the clock, and the sources it can do without. */
export interface PlanSources {
  readonly tasks: TaskSource;
  readonly team: TeamSource;
  readonly payments: PaymentsStore;
  readonly clock: Clock;
  readonly priorities?: Priorities | null;
  readonly calendar?: TimeOffCalendar | null;
  readonly costs?: CostsStore | null;
  /** The projects known by their source's ids; without it a project is its name. */
  readonly projects?: ProjectsStore | null;
  readonly taskUrlBase?: string;
  /** Tells whoever follows the workspace that its tasks were pulled again. */
  readonly tell?: () => Promise<void>;
}
