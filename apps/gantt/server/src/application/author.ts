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
 */
import type { Rights } from '../domain/rights.ts';
import type { Viewer } from '../domain/seen.ts';
import type { Team } from '../domain/team.ts';
import { personOnChart } from '../domain/trackerMatch.ts';
import { roleIn, type Workspace } from '../domain/workspace.ts';

/** Who asks: their rights, and the email they are known by (null: the copy's owner). */
export interface Asker {
  readonly rights: Rights;
  readonly email: string | null;
}

/**
 * Asks who asks again, once a wait is over: with the rights they have then.
 *
 * @throws NoLongerInError when what they asked for is refused them by then.
 */
export type AskedAgain = () => Promise<Asker>;

/** Somebody let in when they asked, and refused once a wait was over: its message says why. */
export class NoLongerInError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NoLongerInError';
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
export function chartPersonOf(copy: Pick<AuthoredCopy, 'held'>, team: Team, email: string | null): string | null {
  const settings = copy.held()?.settings;
  const known = email ?? settings?.owner;
  if (settings === undefined || known === undefined) return null;
  return personOnChart(settings, team, known);
}

/** The person of the plan the chart names for this email; null when it names none. */
export async function personOf(copy: AuthoredCopy, email: string): Promise<string | null> {
  return chartPersonOf(copy, await copy.team(), email);
}

/** The asker as the plan is narrowed for them: their rights, and the team. */
export async function viewerOf(copy: Pick<AuthoredCopy, 'team'>, { rights }: Pick<Asker, 'rights'>): Promise<Viewer> {
  const team = await copy.team();
  return { rights, team: new Set(team.members.map(({ id }) => id)) };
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
