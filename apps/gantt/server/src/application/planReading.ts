// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the plan as last built, whole or only what is asked for, and pulling it again with what that changed: the
 * one way to it for the page and for an agent, so both read the same problems: an agent those left to act on, the page
 * those decided about too, which it lists apart.
 *
 * @remarks
 * The plan is narrowed to the asker's rights first, its problems are found in what is left, and both are filtered
 * after, so nothing the answer tells, its counts and reasons included, goes beyond those rights. What is late is told
 * on the clock's day, not on the day the plan was built.
 *
 * @security whoever reads the plan - it is narrowed to their rights before its problems are found, counted or filtered
 */
import { isFiltering, keptProblems, openProblems, taskPlacesOf, type GanttItem, type Problem } from '@vikha/domain';
import { itemChanges, type ItemChanges } from '../domain/itemChanges.ts';
import { partNotes } from '../domain/pullFailure.ts';
import { builtAsked, type Narrowed, type PlanAsk } from '../domain/planAsk.ts';
import { builtSeen, planSeen, type Built, type Viewer } from '../domain/seen.ts';
import { decisionsUntold, withDismissalsTold } from '../domain/seenDecisions.ts';
import { withoutPicture } from '../domain/profile.ts';
import { withHolidaysInUse } from '../domain/seenHolidays.ts';
import { without } from '../domain/recording.ts';
import { problemsSeen } from '../domain/seenProblems.ts';
import { viewerOf, type AskedAgain, type AuthoredCopy, type ReadingAsker } from './author.ts';
import { planToRead } from './planAsked.ts';
import { workspaceSources, type WorkspaceGiven } from './copyParts.ts';
import { NotConnectedError, type Clock, type SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What the plan is read from: the plan as last built, the copy that knows who asks, the team's day, the shared settings. */
export interface ReadingSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
  readonly clock: Pick<Clock, 'today'>;
  readonly settings: Pick<SettingsStore, 'read'>;
}

/** What the plan is pulled again from. */
interface RefreshSources extends ReadingSources {
  readonly plans: Pick<PlanService, 'last' | 'refresh'>;
}

/** The plan, what could not be read or placed while building it, and its problems. */
export interface PlanFound extends Built {
  readonly problems: readonly Problem[];
}

/** The plan and its problems, with what the filter did when there was one. */
interface PlanRead extends PlanFound {
  readonly filter?: Narrowed;
}

/** What a refresh came to: when the tasks were read, how many there are, what changed since, what could not be read. */
interface RefreshSummary {
  readonly readAt: string;
  readonly items: number;
  readonly sinceLastRead: ItemChanges;
  readonly notes: readonly string[];
  readonly problemCount: number;
}

/** The sources of one workspace's plan, over whichever workspace the copy holds at each read. */
export function planSources(of: WorkspaceGiven & { readonly settings: SettingsStore }): RefreshSources {
  return { ...workspaceSources(of), settings: of.settings };
}

/**
 * The built plan as the viewer may see it, with the problems found in that, those decided about too: the plan holds the
 * decisions the viewer is told of, and what any other is about is left out.
 *
 * @remarks
 * Their rights are taken over this very plan, whose projects may have come since they asked.
 */
export async function foundFor({ clock, settings }: ReadingSources, built: Built, asking: Viewer): Promise<PlanFound> {
  const viewer = { ...asking, rights: asking.rights.over(built.plan) };
  const seen = builtSeen(built, viewer);
  const kept = (await settings.read())?.settings ?? null;
  const problems = problemsSeen(seen.plan, viewer, { today: clock.today(), settings: kept, whole: built.plan });
  const plan = withDismissalsTold(seen.plan, { whole: built.plan, problems: () => problems }, viewer.rights);
  return { ...seen, plan, problems: openProblems(problems, decisionsUntold(built.plan, plan)) };
}

/** The task without what people wrote on it at length: its description, then and now, and its comments. */
function untold(item: GanttItem): GanttItem {
  return {
    ...without(item, ['description', 'comments']),
    history: item.history.filter(({ field }) => field !== 'description'),
  };
}

/**
 * The plan with only the problems left to act on by the decisions it holds, nobody's photo, the public holidays only
 * of the countries in use, and each task without its description and comments: what an agent reads.
 */
export function leftToAct<Found extends PlanFound>(found: Found): Found {
  const { people, items } = found.plan;
  const plan = { ...withHolidaysInUse(found.plan), people: people.map(withoutPicture), items: items.map(untold) };
  return { ...found, plan, problems: openProblems(found.problems, plan) };
}

/**
 * The plan as last built, as the one asking may see it, with every problem found in it: what the page reads, which
 * lists those decided about apart by the decisions the plan holds.
 */
export async function wholePlan(sources: ReadingSources, reader: ReadingAsker): Promise<PlanFound> {
  const { built, asker } = await planToRead(sources.plans, reader);
  return foundFor(sources, built, await viewerOf(sources.copy, asker));
}

/**
 * The plan as last built, as the one asking may see it, with only what they ask for (the whole of it for no filter) and
 * the problems left to act on in that.
 */
export async function readPlan(sources: ReadingSources, ask: PlanAsk, reader: ReadingAsker): Promise<PlanRead> {
  const { built: last, asker } = await planToRead(sources.plans, reader);
  const viewer = await viewerOf(sources.copy, asker);
  const { problems, ...built } = leftToAct(await foundFor(sources, last, viewer));
  if (!isFiltering(ask)) return { ...built, problems };
  const today = sources.clock.today();
  const at = { me: viewer.rights.person, today, places: taskPlacesOf(last.plan.items) };
  const { filter, ...asked } = builtAsked(built, ask, at);
  const kept = keptProblems(problems, asked.plan, [filter.applied, today]);
  const leftOut = { ...filter.leftOut, problems: problems.length - kept.length };
  return { ...asked, problems: kept, filter: { ...filter, leftOut } };
}

/** The plan pulled again or, with no tracker connected, as it is kept: there is nothing to pull then. */
async function pulledOrKept(plans: RefreshSources['plans']): Promise<Built> {
  try {
    return await plans.refresh();
  } catch (error) {
    if (error instanceof NotConnectedError) return plans.last();
    throw error;
  }
}

/** The sources for whom no tracker connected is no failure: a refresh answers then with the plan as it is kept. */
export function refreshingAnyway(sources: RefreshSources): RefreshSources {
  const { plans } = sources;
  return { ...sources, plans: { last: () => plans.last(), refresh: () => pulledOrKept(plans) } };
}

/**
 * Pull the tasks again: the plan rebuilt and every problem found in it, as the one asking may see them once the pull has
 * ended.
 *
 * @throws what the pull does, and NoLongerInError when they are let in no more by then.
 */
export async function refreshPlan(sources: RefreshSources, asked: AskedAgain): Promise<PlanFound> {
  const pulled = await sources.plans.refresh();
  return foundFor(sources, pulled, await viewerOf(sources.copy, await asked()));
}

/** Pull the tasks again and sum up what came, among what the one asking may see then; throws as {@link refreshPlan}. */
export async function refreshSummary(sources: RefreshSources, asked: AskedAgain): Promise<RefreshSummary> {
  const held = await sources.plans.last();
  const pulled = await sources.plans.refresh();
  const viewer = await viewerOf(sources.copy, await asked());
  const found = await foundFor(sources, pulled, viewer);
  const { plan, notes, problems } = leftToAct(found);
  return {
    readAt: plan.asOf,
    items: plan.items.length,
    sinceLastRead: itemChanges(planSeen(held.plan, viewer).items, found.plan.items),
    notes: [...notes, ...partNotes(plan)],
    problemCount: problems.length,
  };
}
