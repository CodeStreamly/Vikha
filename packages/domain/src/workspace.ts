// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as the copy runs on them, as the server answers them (`GET /api/workspace`) and the
 * workspace's settings window shows them.
 *
 * @remarks
 * No token is in it: the tracker's only as whether one is set, the calendar's secret address not at all.
 */
import type { TaskStatus } from './plan.ts';

/** A person of the team as the settings list them; the email is empty when none is known. */
export interface WorkspacePerson {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

/** Where the workspace's tasks come from, as the copy reads them. */
export interface WorkspaceTracker {
  /** The tracker's site, without a slash at its end; empty when none is set. */
  readonly site: string;
  readonly email: string;
  readonly project: string;
  /** The page whose table ranks the projects; empty when none. */
  readonly prioritiesPage: string;
  readonly tokenSet: boolean;
  /** The tracker's fields the chart reads, by the tracker's ids; null: its usual ones. */
  readonly fields: { readonly project: string; readonly start: string } | null;
  /** The tracker's status names as the chart's; null: its usual ones. */
  readonly statuses: Readonly<Record<string, TaskStatus>> | null;
}

/** The workspace's settings as the copy runs on them. */
export interface WorkspaceView {
  readonly name: string;
  readonly tracker: WorkspaceTracker;
  /** The time-off calendar's id; empty when none. */
  readonly calendar: string;
  /** The time zone the team's days are counted in. */
  readonly timezone: string;
  readonly team: readonly WorkspacePerson[];
}
