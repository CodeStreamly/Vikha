// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A workspace: its name, what it connects to and the tokens it holds for that.
 *
 * @remarks
 * A copy holds one workspace today (#11 brings more). Its settings and tokens are kept in the database, the tokens
 * encrypted; a value the copy's environment sets wins over the kept one.
 */
import type { TaskStatus } from '@vikha/domain';
import type { TeamToml } from './team.ts';

/** The tracker's fields the chart reads besides its standard ones, by the tracker's own field ids. */
export interface TrackerFields {
  /** The field that names an item's project. */
  readonly project: string;
  /** The field that holds an item's start date. */
  readonly start: string;
}

/** Where the workspace's tasks come from: the tracker's site and project, the account that reads it, the priorities page. */
export interface TrackerSettings {
  /** The tracker's site, without a slash at its end; empty when none is set. */
  readonly site: string;
  /** The project the chart reads. */
  readonly project: string;
  /** The account's email. */
  readonly email: string;
  /** The page whose table ranks the projects; empty when none. */
  readonly prioritiesPage: string;
  /** The fields the chart reads; when absent, the tracker's usual ones. */
  readonly fields?: TrackerFields | undefined;
  /** The tracker's status names as the chart's; when absent, the tracker's usual ones. */
  readonly statuses?: Readonly<Record<string, TaskStatus>> | undefined;
}

/** Where the team's time off comes from. */
interface TimeOffSettings {
  /** The calendar's id, read through its API once the PM has given consent; empty when none. */
  readonly calendarId: string;
}

/** What a workspace connects to. */
export interface WorkspaceSettings {
  /** The task tracker. */
  readonly tracker: TrackerSettings;
  /** The time off calendar. */
  readonly timeOff: TimeOffSettings;
  /** The team: its people, their norms and the time zone; absent until it is moved in from the team file. */
  readonly team?: TeamToml | undefined;
}

/** The tokens a workspace holds; an empty one is not set. */
export interface WorkspaceSecrets {
  /** The tracker account's API token. */
  readonly trackerToken: string;
  /** The time off calendar's secret address, when it is read without its API. */
  readonly timeOffAddress: string;
}

/** A workspace before it is kept. */
export interface WorkspaceDraft {
  /** Its name. */
  readonly name: string;
  /** What it connects to. */
  readonly settings: WorkspaceSettings;
  /** The tokens it holds. */
  readonly secrets: WorkspaceSecrets;
}

/** A kept workspace. */
export interface Workspace extends WorkspaceDraft {
  /** Its id. */
  readonly id: string;
}
