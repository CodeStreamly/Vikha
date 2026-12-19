// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who a change is recorded by: the person of the plan the server knows the caller as, never one the caller names.
 *
 * @remarks
 * The chart names a person by the tracker person they matched, else by the team's records (`domain/trackerMatch.ts`).
 * The copy's owner holds every right, so an owner the plan does not name records under the person they choose; anyone
 * else the plan does not name records under nobody, which recording refuses.
 */
import type { Team } from '../domain/team.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import { roleIn, type Workspace, type WorkspaceSettings } from '../domain/workspace.ts';

/** What naming an author reads of the copy: its workspace and its team. */
interface AuthoredCopy {
  held(): Workspace | null;
  team(): Promise<Team>;
}

/** The person of the plan the chart names for this email; null when it names none or the copy holds no workspace. */
async function namedOnChart(
  copy: AuthoredCopy,
  settings: WorkspaceSettings | undefined,
  email: string | undefined,
): Promise<string | null> {
  if (settings === undefined || email === undefined) return null;
  return personOnChart(settings.matches, await copy.team(), email);
}

/**
 * The person of the plan a change by this email (null: the copy's owner) is recorded by, the one asked kept only for an
 * owner the plan does not name; empty for anyone else it does not name.
 */
export async function authorOf(copy: AuthoredCopy, email: string | null, asked: string): Promise<string> {
  const settings = copy.held()?.settings;
  const isOwner = email === null || (settings !== undefined && roleIn(settings, email) === 'owner');
  const named = await namedOnChart(copy, settings, email ?? settings?.owner);
  return named ?? (isOwner ? asked : '');
}
