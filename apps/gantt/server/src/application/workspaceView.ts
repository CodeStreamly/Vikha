// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as the copy runs on them, for its settings window: its name, tracker, calendar, time zone
 * and team.
 *
 * @remarks
 * The tokens never leave: the tracker's token only as whether one is set, the calendar's secret address not at all.
 * The team goes only to one who may see the people.
 *
 * @knownIssue scope - a workspace drafted from the copy's environment runs on the environment's values where they
 * differ from the kept ones (`environment.ts` → envFor); this view shows the kept ones.
 */
import type { Access, WorkspaceView } from '@vikha/domain';
import type { Team } from '../domain/team.ts';
import type { Workspace } from '../domain/workspace.ts';

/** What the view reads of the copy: the workspace held now and the team it runs on. */
interface HeldCopy {
  held(): Workspace | null;
  team(): Promise<Team>;
}

/** The workspace's settings as the copy runs on them, as this access may see them; null in an empty copy. */
export async function workspaceView(copy: HeldCopy, access: Access): Promise<WorkspaceView | null> {
  const workspace = copy.held();
  if (workspace === null) return null;
  const { tracker, timeOff } = workspace.settings;
  const team = await copy.team();
  return {
    name: workspace.name,
    tracker: {
      site: tracker.site,
      email: tracker.email,
      project: tracker.project,
      prioritiesPage: tracker.prioritiesPage,
      tokenSet: workspace.secrets.trackerToken !== '',
      fields: tracker.fields ?? null,
      statuses: tracker.statuses ?? null,
    },
    calendar: timeOff.calendarId,
    timezone: team.timezone,
    team: access.areas.people === 'none' ? [] : team.members.map(({ id, name, email }) => ({ id, name, email })),
  };
}
