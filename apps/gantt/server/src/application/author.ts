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
import { OWNERS_RIGHTS, type PlanGround, type Rights } from '../domain/rights.ts';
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
export type AskedAgain<Who extends Asker = Asker> = () => Promise<Who>;

/** Somebody let in when they asked, and refused once a wait was over: its message says why. */
export class NoLongerInError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NoLongerInError';
}

/** Gives the projects and people of the plan a save is made over, which is at hand: nothing is waited for. */
export type GroundAtHand = () => Promise<PlanGround>;

/**
 * Makes sure, right before a save is written, that whoever makes it holds the rights it was judged by still.
 *
 * @invariant it reads the stores alone: it runs in the line of the plan, where a wait for the plan never ends
 *
 * @throws NoLongerInError when they hold others by now, or none.
 */
export type HeldStill = (ground: GroundAtHand) => Promise<void>;

/** Who saves: the rights the save is judged by, and how it is made sure that they hold them when it is written. */
export interface Saver {
  readonly rights: Rights;
  readonly heldStill: HeldStill;
}

/** Who asks for a save. */
export interface SavingAsker extends Asker, Saver {}

/** Who asks to read, and who asks again once the plan had to be waited for. */
export interface ReadingAsker extends Asker {
  readonly again: AskedAgain;
}

/** What Vikha saves by itself: with the owner's rights, which nobody takes from it. */
export const BY_ITSELF: Saver = { rights: OWNERS_RIGHTS, heldStill: () => Promise.resolve() };

/** What one whose rights changed since they opened what they save is told. */
const CHANGED =
  'What you may do in this workspace changed since you opened it. Look at it again, then make your change.';

/** The rights a person holds now over this ground, where their rights need one; null when they have none. */
type RightsHeld = (ground: GroundAtHand) => Promise<Rights | null>;

/**
 * Makes sure that the rights held now are those a save was judged by, over the same plan; `left` tells one who has none
 * by now.
 *
 * @remarks
 * Rights that need no plan, the owner's, are compared as they are: a plan that cannot be drawn stops no save of theirs.
 *
 * @security every save - a place taken away or changed while the save stood in line refuses it, whatever the change
 */
export function holdingStill(judgedBy: Rights, left: string, heldNow: RightsHeld): HeldStill {
  return async (ground) => {
    const asked: PlanGround[] = [];
    const now = await heldNow(async () => {
      const plan = await ground();
      asked.push(plan);
      return plan;
    });
    if (now === null) throw new NoLongerInError(left);
    const before = asked.reduce((rights, plan) => rights.over(plan), judgedBy);
    if (JSON.stringify(now.told) !== JSON.stringify(before.told)) throw new NoLongerInError(CHANGED);
  };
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
