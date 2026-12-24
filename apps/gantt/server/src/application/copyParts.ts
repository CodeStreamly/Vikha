// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the copy's workspace is made of and kept with: the parts over it, and what keeps it (`workspace.ts`). */
import type { Fixed } from '../domain/settingsRunning.ts';
import type { Workspace } from '../domain/workspace.ts';
import type { CostsService } from './costs.ts';
import type { PaymentsService } from './money.ts';
import type { CalendarAccounts, Clock, DecisionsStore, PeopleStores, TakenEventsStore, TeamSource } from './ports.ts';
import type { ProfilesService } from './profiles.ts';
import type { ProjectsService } from './projectChanges.ts';
import type { PlanService } from './refresh.ts';
import type { Belonging, DemoContent, MembersStore, WorkspaceFiles, Workspaces } from './workspacePorts.ts';

/** What the team's calendar is connected with: the service asked now, and what was taken in from each calendar. */
export interface CalendarParts {
  /** The accounts that can be let in; null when none can: the copy has no client of its own, or its environment sets the calendar. */
  accounts(): CalendarAccounts | null;
  readonly taken: TakenEventsStore;
}

/**
 * What follows the workspace: its plan, money, projects and team, what is kept about its people, the tracker it pulls (if any), its time zone and clock,
 * and the settings the copy's environment sets for it.
 */
export interface Parts extends PeopleStores {
  readonly plans: PlanService;
  readonly money: PaymentsService;
  readonly costs: CostsService;
  readonly projects: ProjectsService;
  /** What was decided about the plan's problems. */
  readonly decisions: DecisionsStore;
  /** What its people chose to be known by. */
  readonly profiles: ProfilesService;
  readonly team: TeamSource;
  /** The connected tracker's name, as the workspace calls it; null when no tracker is set to pull. */
  readonly tracker: string | null;
  readonly zone: string;
  readonly clock: Clock;
  readonly fixed: Fixed;
  readonly calendars: CalendarParts;
}

/**
 * What the copy's workspace is kept with: the store, the files beside it, the studio a demo is filled with, its
 * members and who belongs to the copy's workspaces, whether it is the copy's first, how its parts are made, where it
 * logs.
 */
export interface CopyDeps {
  readonly store: Workspaces;
  readonly belonging: Belonging;
  readonly files: WorkspaceFiles;
  readonly demo: DemoContent;
  readonly members: MembersStore;
  /** The parts over this workspace, or over none. */
  readonly partsOf: (workspace: Workspace | null) => Promise<Parts>;
  /** One line to the server's log. */
  readonly say: (line: string) => void;
  /** Whether the workspace is held beside the copy's first, so a demo made in it is kept beside the others (#379). */
  readonly isBeside?: boolean;
}

/** What holds the parts over the workspace the copy has now. */
export interface PartsHolder {
  /** The parts as they are now. */
  parts(): Parts;
}

/** A clock that always reads the time of the workspace the copy's workspace holds now, so a schedule follows a change. */
export function heldClock(copy: PartsHolder): Clock {
  return { today: () => copy.parts().clock.today(), minute: () => copy.parts().clock.minute() };
}

/** What hears the parts made again. */
export type Watcher = (parts: Parts) => Promise<void>;
