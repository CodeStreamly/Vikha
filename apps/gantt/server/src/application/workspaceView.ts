// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings as the copy runs on them, for its settings window: its name, tracker, calendar, time zone,
 * team, AI, automations and where problems go (Vikha's developers on GitHub until the owner chooses), which every
 * member reads on its own too.
 *
 * @remarks
 * The tokens never leave: the tracker's token only as whether one is set, the calendar's secret address not at all.
 * The team goes only to one who may see the people. Where the copy's environment sets a value (a workspace drafted from
 * it), the view shows the environment's value, the one the copy runs on, and names the part as fixed.
 */
import { FIXED_PARTS, type Access, type WorkspaceProblems, type WorkspaceView } from '@vikha/domain';
import { holdsExample } from '../domain/example.ts';
import { automationsSeen } from '../domain/settingsSeen.ts';
import type { Team } from '../domain/team.ts';
import type { Workspace } from '../domain/workspace.ts';
import type { Fixed } from '../domain/workspaceChange.ts';

/** What the view reads of the copy: the workspace held now, the team it runs on, what its environment sets. */
interface HeldCopy {
  held(): Workspace | null;
  team(): Promise<Team>;
  parts(): { readonly fixed: Fixed };
}

/** The settings as the server answers them: also whether the workspace still holds the example it started from. */
interface AnsweredView extends WorkspaceView {
  readonly example: boolean;
}

/** The tracker as the copy runs on it: the environment's value where it sets one. */
function trackerOf(workspace: Workspace, fixed: Fixed): WorkspaceView['tracker'] {
  const { tracker } = workspace.settings;
  return {
    site: fixed.site ?? tracker.site,
    email: fixed.email ?? tracker.email,
    project: fixed.project ?? tracker.project,
    prioritiesPage: fixed.prioritiesPage ?? tracker.prioritiesPage,
    tokenSet: fixed.token !== undefined || workspace.secrets.trackerToken !== '',
    fields: tracker.fields ?? null,
    statuses: tracker.statuses ?? null,
  };
}

/** Where problems go in the workspace held now: the owner's choice, Vikha's developers on GitHub until there is one. */
export function problemsIn(copy: Pick<HeldCopy, 'held'>): WorkspaceProblems {
  return copy.held()?.settings.problems ?? { to: 'github' };
}

/** The workspace's settings as the copy runs on them, as this access may see them; null in an empty copy. */
export async function workspaceView(copy: HeldCopy, access: Access): Promise<AnsweredView | null> {
  const workspace = copy.held();
  if (workspace === null) return null;
  const { fixed } = copy.parts();
  const { timeOff, ai, automations } = workspace.settings;
  const team = await copy.team();
  return {
    name: workspace.name,
    tracker: trackerOf(workspace, fixed),
    calendar: fixed.calendar ?? timeOff.calendarId,
    timezone: team.timezone,
    team: access.areas.people === 'none' ? [] : team.members.map(({ id, name, email }) => ({ id, name, email })),
    ai: ai ?? null,
    automations: automationsSeen(automations ?? [], access.projects),
    problems: problemsIn(copy),
    fixed: FIXED_PARTS.filter((part) => fixed[part] !== undefined),
    example: holdsExample(workspace.settings),
  };
}
