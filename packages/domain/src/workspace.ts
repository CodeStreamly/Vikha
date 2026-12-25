// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as the copy runs on them, as the server answers them (`GET /api/workspace`) and the
 * workspace's settings window shows them.
 *
 * @remarks
 * No token is in it: the tracker's only as whether one is set, the calendar's secret address not at all. A save
 * from the window sends a {@link WorkspaceChange} (`PUT /api/workspace`).
 */
import type { WorkspaceHolidays } from './holidays.ts';
import type { TaskStatus } from './plan.ts';
import type { TeamCalendar, TeamCalendarAsked } from './teamCalendar.ts';
import { projectsText, type TrackerProjects } from './trackerProjects.ts';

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
  /** The projects of the tracker the workspace reads. */
  readonly projects: TrackerProjects;
  /** The page whose table ranks the projects; empty when none. */
  readonly prioritiesPage: string;
  readonly tokenSet: boolean;
  /** The tracker's fields the chart reads, by the tracker's ids; null: its usual ones. */
  readonly fields: { readonly project: string; readonly start: string } | null;
  /** The tracker's status names as the chart's; null: its usual ones. */
  readonly statuses: Readonly<Record<string, TaskStatus>> | null;
}

/** The workspace's AI as its settings keep it: whether it is on, the model and effort, what every agent reads first. */
export interface WorkspaceAi {
  readonly on: boolean;
  readonly provider: 'anthropic';
  readonly model?: 'fable' | 'opus' | 'sonnet' | 'haiku';
  readonly effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** What every agent reads before it works. */
  readonly guide?: string;
  /** Whether tasks are proposed from meetings. */
  readonly meetings?: boolean;
  /** Who sees an agent's sessions: the project's team, or only who started it. */
  readonly sessions?: 'team' | 'own';
}

/** The AI's settings a workspace that never saved any is shown with: off, with none of the rest chosen. */
export const USUAL_AI: WorkspaceAi = { on: false, provider: 'anthropic' };

/** One of the workspace's automations: when it runs, for which project, what it does and where it says it. */
export interface WorkspaceAutomation {
  readonly id: string | null;
  readonly template: string | null;
  readonly on: boolean;
  readonly trigger: 'weekly' | 'daily' | 'problem';
  /** The problem rule it answers; null for any. */
  readonly kind: string | null;
  /** The project it is for; null: every project. */
  readonly project: string | null;
  readonly action: 'draftReport' | 'digest' | 'remind' | 'task';
  readonly channel: 'inapp' | 'mail' | 'slack';
}

/**
 * Where a person's «Report a problem» goes, as the workspace's owner chose it: Vikha's developers on GitHub, the team's
 * own form at an https address, the admin's e-mail, or nowhere.
 *
 * @remarks
 * A security hole goes privately to Vikha's developers whatever is chosen here.
 */
export type WorkspaceProblems =
  | { readonly to: 'github' }
  | { readonly to: 'link'; readonly link: string }
  | { readonly to: 'email'; readonly email: string }
  | { readonly to: 'off' };

/** Where problems go in a workspace whose owner never chose: to Vikha's developers on GitHub. */
export const USUAL_PROBLEMS: WorkspaceProblems = { to: 'github' };

/** A setting the copy's environment (or its team file) sets for a workspace drafted from it: it wins over the kept one. */
export type FixedPart = 'site' | 'project' | 'email' | 'token' | 'prioritiesPage' | 'calendar' | 'timezone';

/** The workspace's settings as the copy runs on them. */
export interface WorkspaceView {
  readonly name: string;
  /** The icon as a picture's `data:` address; null when it has none, so the first letter of the name stands for it. */
  readonly logo: string | null;
  /** The workspace's own part of its address: `acme` of https://acme.vikha.local. */
  readonly address: string;
  readonly tracker: WorkspaceTracker;
  /** The time-off calendar's id; empty when none. */
  readonly calendar: string;
  /** The team's calendar an account connected; null when none did. */
  readonly teamCalendar: TeamCalendar | null;
  /** Whether an account's calendar can be connected here. */
  readonly connectsCalendar: boolean;
  /** The time zone the team's days are counted in. */
  readonly timezone: string;
  /** Its country's public holidays, and what it changed of them. */
  readonly holidays: WorkspaceHolidays;
  readonly team: readonly WorkspacePerson[];
  /** The AI's settings; null until they are first saved. */
  readonly ai: WorkspaceAi | null;
  readonly automations: readonly WorkspaceAutomation[];
  /** Where problems go; Vikha's developers on GitHub until the owner chooses. */
  readonly problems: WorkspaceProblems;
  /** The settings the copy's environment sets, shown with its values: changed there, never here. */
  readonly fixed: readonly FixedPart[];
  /** Whether the workspace still holds the example it started from. */
  readonly example: boolean;
}

/** The tracker as a save sets it: what the view shows, without whether a token is set. */
export type TrackerChange = Omit<WorkspaceTracker, 'tokenSet'>;

/** A save of the workspace's settings: every part the server keeps, as the window left it. */
export interface WorkspaceChange {
  readonly name: string;
  /** The icon as a picture's `data:` address; null takes it away. */
  readonly logo: string | null;
  /** The workspace's own part of a new address, which its owner alone gives; null keeps the one it has. */
  readonly address: string | null;
  readonly tracker: TrackerChange;
  /** A new token for the tracker's account; null keeps the one set. */
  readonly token: string | null;
  readonly calendar: string;
  /** The calendar connected or chosen now, or `off` to let the connected one go; null keeps what is there. */
  readonly teamCalendar: TeamCalendarAsked | 'off' | null;
  readonly timezone: string;
  readonly holidays: WorkspaceHolidays;
  readonly ai: WorkspaceAi | null;
  readonly automations: readonly WorkspaceAutomation[];
  readonly problems: WorkspaceProblems;
}

/** Why a save was made: the person's comment (may be empty) and what it changed, in words. */
export interface WorkspaceWhy {
  readonly comment: string;
  readonly summary: string;
}

/** The parts the copy's environment may set, in the window's order. */
export const FIXED_PARTS: readonly FixedPart[] = [
  'site',
  'project',
  'email',
  'token',
  'prioritiesPage',
  'calendar',
  'timezone',
];

/** Each part the environment may set, as a change asks for it. */
const ASKED: Readonly<Record<FixedPart, (change: WorkspaceChange) => string | null>> = {
  site: (change) => change.tracker.site,
  project: (change) => projectsText(change.tracker.projects),
  email: (change) => change.tracker.email,
  token: (change) => change.token,
  prioritiesPage: (change) => change.tracker.prioritiesPage,
  calendar: (change) => change.calendar,
  timezone: (change) => change.timezone,
};

/**
 * The value a change asks for a part the environment may set; null: it leaves the part as set (a token not typed).
 *
 * @remarks
 * The projects are their text ({@link projectsText}): the same ones in another order ask for the same value.
 */
export function askedOf(change: WorkspaceChange, part: FixedPart): string | null {
  return ASKED[part](change);
}
