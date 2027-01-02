// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the copy's workspace is made of and kept with: the parts over it, and what keeps it (`workspace.ts`). */
import type { Fixed } from '../domain/settingsRunning.ts';
import type { Workspace } from '../domain/workspace.ts';
import type { AuthoredCopy } from './author.ts';
import type { Moment } from './accessPorts.ts';
import type { CostsService } from './costs.ts';
import type { DemoContent } from './demoPorts.ts';
import type { OwnTasksService } from './ownTasks.ts';
import type { PaymentsService } from './money.ts';
import type {
  CalendarAccounts,
  ChangeFeed,
  Clock,
  DecisionsStore,
  ErrorReporter,
  PeopleStores,
  TakenEventsStore,
  TeamSource,
  WorkStore,
} from './ports.ts';
import type { ProfilesService } from './profiles.ts';
import type { ProjectsService } from './projectChanges.ts';
import type { PlanService } from './refresh.ts';
import type { Belonging, MembersStore, WorkspaceFiles, Workspaces } from './workspacePorts.ts';

/** What the team's calendar is connected with: the service asked now, and what was taken in from each calendar. */
export interface CalendarParts {
  /** The accounts that can be let in; null when none can: the copy has no client of its own, or its environment sets the calendar. */
  accounts(): CalendarAccounts | null;
  readonly taken: TakenEventsStore;
}

/**
 * The parts of the workspace a request is served with as they are (`interface/services.ts`): its money, procurements
 * and projects, what was decided and what is kept about its people.
 */
export interface ServedParts extends PeopleStores {
  readonly money: PaymentsService;
  readonly costs: CostsService;
  /** What each project is called, and the changes to it. */
  readonly projects: ProjectsService;
  /** What was decided about the plan's problems. */
  readonly decisions: DecisionsStore;
  /** What its people chose to be known by: their names and photos. */
  readonly profiles: ProfilesService;
  /** The statuses and types of its tasks. */
  readonly work: WorkStore;
  /** Its tasks kept in Vikha itself. */
  readonly tasks: OwnTasksService;
}

/**
 * What follows the workspace: the parts served as they are, its plan and team, the tracker it pulls (if any), its time
 * zone and clock, and the settings the copy's environment sets for it.
 */
export interface Parts extends ServedParts {
  readonly plans: PlanService;
  readonly team: TeamSource;
  /** The connected tracker's name, as the workspace calls it; null when no tracker is set to pull. */
  readonly tracker: string | null;
  readonly zone: string;
  readonly clock: Clock;
  readonly fixed: Fixed;
  readonly calendars: CalendarParts;
}

/**
 * What holding a workspace takes: its store, the feed its changes are told on, by this server or another, the files
 * beside it, how its parts are made, now, and where a change that could not be taken up is told.
 */
export interface HoldingDeps {
  readonly store: Workspaces;
  readonly feed: Pick<ChangeFeed, 'hear'>;
  readonly files: WorkspaceFiles;
  /** The parts over this workspace, or over none. */
  readonly partsOf: (workspace: Workspace | null) => Promise<Parts>;
  readonly moment: Moment;
  readonly reporter: ErrorReporter;
}

/**
 * What the copy's workspace is kept with: what holding it takes, the studio a demo is filled with, its members and who
 * belongs to the copy's workspaces, whether it is the copy's first, where it logs.
 */
export interface CopyDeps extends HoldingDeps {
  readonly belonging: Belonging;
  readonly demo: DemoContent;
  readonly members: MembersStore;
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

/** What is read of the workspace held at each call: its clock, its plan and its time zone. */
interface HeldParts {
  readonly clock: Clock;
  readonly plans: Pick<PlanService, 'last' | 'refresh' | 'pulledAt'>;
  readonly zone: () => string;
}

/** The clock, the plan and the zone of whichever workspace the copy holds at each call, so what keeps them follows a change. */
export function heldParts(copy: PartsHolder): HeldParts {
  return {
    clock: { today: () => copy.parts().clock.today(), minute: () => copy.parts().clock.minute() },
    plans: {
      last: (waited) => copy.parts().plans.last(waited),
      refresh: () => copy.parts().plans.refresh(),
      pulledAt: () => copy.parts().plans.pulledAt(),
    },
    zone: () => copy.parts().zone,
  };
}

/** A clock that always reads the time of the workspace the copy's workspace holds now, so a schedule follows a change. */
export function heldClock(copy: PartsHolder): Clock {
  return heldParts(copy).clock;
}

/** What the use cases over one workspace are given: its plan, and the copy that holds it. */
export interface WorkspaceGiven<Copy extends PartsHolder = AuthoredCopy & PartsHolder> {
  readonly plan: PlanService;
  readonly workspace: Copy;
}

/** What those use cases read: the plan as last built, the copy that knows who asks, and the clock. */
interface WorkspaceSources<Copy> {
  readonly plans: PlanService;
  readonly copy: Copy;
  readonly clock: Clock;
}

/** The sources of one workspace's use cases, over whichever workspace the copy holds at each. */
export function workspaceSources<Copy extends PartsHolder>(of: WorkspaceGiven<Copy>): WorkspaceSources<Copy> {
  return { plans: of.plan, copy: of.workspace, clock: heldClock(of.workspace) };
}

/** What hears the parts made again. */
export type Watcher = (parts: Parts) => Promise<void>;
