// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as the copy runs on them, which the settings' window shows and sends back with a save: the
 * value the copy's environment sets where it sets one, else the one kept, else the usual one.
 */
import { projectsIn, USUAL_PROBLEMS, type FixedPart, type WorkspaceChange } from '@vikha/domain';
import { holidaysIn } from './holidaysSaved.ts';
import { teamFrom } from './team.ts';
import type { TrackerSettings, Workspace } from './workspace.ts';

/** What the copy's environment sets for the workspace held, by part: the value it runs on, its projects as their text. */
export type Fixed = Readonly<Partial<Record<FixedPart, string>>>;

/** The parts of a save the window sends back as shown: all but those only a change says, and the automations. */
type Shown = Omit<WorkspaceChange, 'address' | 'token' | 'teamCalendar' | 'automations'>;

/** The tracker as the copy runs on it; null for the fields and the statuses when its usual ones are read. */
function trackerRunning(tracker: TrackerSettings, fixed: Fixed): Shown['tracker'] {
  return {
    site: fixed.site ?? tracker.site,
    email: fixed.email ?? tracker.email,
    projects: fixed.project === undefined ? tracker.projects : projectsIn(fixed.project),
    prioritiesPage: fixed.prioritiesPage ?? tracker.prioritiesPage,
    fields: tracker.fields ?? null,
    statuses: tracker.statuses ?? null,
  };
}

/** The workspace's settings as a copy whose environment sets these runs on them; the AI null until first saved. */
export function settingsRunning({ name, settings }: Workspace, fixed: Fixed): Shown {
  return {
    name,
    logo: settings.logo ?? null,
    tracker: trackerRunning(settings.tracker, fixed),
    calendar: fixed.calendar ?? settings.timeOff.calendarId,
    timezone: fixed.timezone ?? teamFrom(settings.team ?? {}).timezone,
    holidays: holidaysIn(settings.holidays),
    ai: settings.ai ?? null,
    problems: settings.problems ?? USUAL_PROBLEMS,
  };
}
