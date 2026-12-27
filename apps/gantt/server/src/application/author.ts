// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who asks, on the plan: the person the server knows the caller as, whom a change is recorded by and the plan is narrowed
 * for, never one the caller names.
 *
 * @remarks
 * The chart names a person by the tracker person they matched, else by the team's records (`domain/trackerMatch.ts`).
 * The copy's owner holds every right, so an owner the plan does not name records under the person they choose; anyone
 * else the plan does not name records under nobody, which recording refuses.
 *
 * @knownIssue defect - somebody invited into a workspace with no tracker is on nobody's team, so what they may change
 * is offered to them and then refused (#497)
 */
import type { Access } from '@vikha/domain';
import type { Viewer } from '../domain/seen.ts';
import type { Team } from '../domain/team.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import { roleIn, type Workspace } from '../domain/workspace.ts';

/** Who asks: their access, and the email they are known by (null: the copy's owner). */
export interface Asker {
  readonly access: Access;
  readonly email: string | null;
}

/** What naming an author reads of the copy: its workspace and its team. */
export interface AuthoredCopy {
  held(): Workspace | null;
  team(): Promise<Team>;
}

/**
 * The person of the plan the chart names for this email (null: the copy's owner); null when it names none or the copy
 * holds no workspace.
 */
function chartPersonOf(copy: AuthoredCopy, team: Team, email: string | null): string | null {
  const settings = copy.held()?.settings;
  const known = email ?? settings?.owner;
  if (settings === undefined || known === undefined) return null;
  return personOnChart(settings, team, known);
}

/** The person of the plan the chart names for this email; null when it names none. */
export async function personOf(copy: AuthoredCopy, email: string): Promise<string | null> {
  return chartPersonOf(copy, await copy.team(), email);
}

/** The asker as the plan is narrowed for them: their access, who the chart names them as, and the team. */
export async function viewerOf(copy: AuthoredCopy, { access, email }: Asker): Promise<Viewer> {
  const team = await copy.team();
  return { access, person: chartPersonOf(copy, team, email), team: new Set(team.members.map(({ id }) => id)) };
}

/**
 * The person of the plan a change by this email (null: the copy's owner) is recorded by, the one asked kept only for an
 * owner the plan does not name; empty for anyone else it does not name.
 */
export async function authorOf(copy: AuthoredCopy, email: string | null, asked: string): Promise<string> {
  const settings = copy.held()?.settings;
  const isOwner = email === null || (settings !== undefined && roleIn(settings, email) === 'owner');
  return chartPersonOf(copy, await copy.team(), email) ?? (isOwner ? asked : '');
}
