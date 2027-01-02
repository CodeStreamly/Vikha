// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plan as last built, for a save made over it and for one who reads it: whoever asks is judged once it has come,
 * however long it had to be waited for.
 */
import type { GanttPlan } from '@vikha/domain';
import { planSeen, type Built } from '../domain/seen.ts';
import { viewerOf, type Asker, type AuthoredCopy, type ReadingAsker, type Saver } from './author.ts';
import type { Clock } from './ports.ts';

/** Where the plan as last built is read; `waited` runs once it has come, when a pull or a save had to end before it. */
export interface LastPlan {
  last(waited?: () => Promise<void>): Promise<Built>;
}

/** What a save over the plan is made with: the plan as last built, the copy that knows who asks, and the clock. */
export interface SavingSources {
  readonly plans: LastPlan;
  readonly copy: AuthoredCopy;
  readonly clock: Pick<Clock, 'minute'>;
}

/**
 * The plan a save is made over, and its maker, made sure of once it has come, with their rights over that plan: the
 * people and projects it holds are those the save is judged by.
 *
 * @security every save written outside the line of the plan - it goes by the place its person holds when it is written
 *
 * @throws NoLongerInError when they hold others by then, or none.
 */
export async function planToSave<Who extends Saver>(
  plans: LastPlan,
  maker: Who,
): Promise<{ readonly built: Built; readonly saver: Who }> {
  const built = await plans.last();
  await maker.heldStill(() => Promise.resolve(built.plan));
  return { built, saver: { ...maker, rights: maker.rights.over(built.plan) } };
}

/**
 * The plan for one who reads it, and who they are by then, with their rights over that very plan: asked again only when
 * a pull or a save had to end first.
 *
 * @security every reading of the plan - it is narrowed to the rights held when it is sent, over the people and projects
 *   it is sent with
 *
 * @throws NoLongerInError when they are let in no more by then.
 */
export async function planToRead(
  plans: LastPlan,
  asker: ReadingAsker,
): Promise<{ readonly built: Built; readonly asker: Asker }> {
  let asking: Asker = asker;
  const built = await plans.last(async () => {
    asking = await asker.again();
  });
  return { built, asker: { ...asking, rights: asking.rights.over(built.plan) } };
}

/** What somebody's own part of the plan is read from: the plan as last built, and the copy, which knows its team. */
export interface PlanOfCopy {
  readonly plan: LastPlan;
  readonly workspace: Pick<AuthoredCopy, 'team'>;
}

/** The plan as somebody sees it, and who they are as it is told. */
export interface PlanSeen {
  readonly seen: GanttPlan;
  readonly asker: Asker;
}

/**
 * The plan as whoever reads it sees it once it has come, and who they are by then.
 *
 * @throws as {@link planToRead}.
 */
export async function planSeenBy({ plan, workspace }: PlanOfCopy, reader: ReadingAsker): Promise<PlanSeen> {
  const { built, asker } = await planToRead(plan, reader);
  return { seen: planSeen(built.plan, await viewerOf(workspace, asker)), asker };
}
