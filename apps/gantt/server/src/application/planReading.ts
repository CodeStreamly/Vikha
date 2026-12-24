// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the plan as last built, whole or only what is asked for, and pulling it again with what that changed: the
 * one way to it for the page and for an agent, so both read the same problems.
 *
 * @remarks
 * The plan is narrowed to the asker's rights first, its problems are found in what is left, and both are filtered
 * after, so nothing the answer tells, its counts and reasons included, goes beyond those rights. What is late is told
 * on the clock's day, not on the day the plan was built.
 */
import { isFiltering, keptProblems, type Problem } from '@vikha/domain';
import { itemChanges, type ItemChanges } from '../domain/itemChanges.ts';
import { builtAsked, type Narrowed, type PlanAsk } from '../domain/planAsk.ts';
import { builtSeen, planSeen, type Built, type Viewer } from '../domain/seen.ts';
import { problemsSeen } from '../domain/seenProblems.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import { heldClock } from './copyParts.ts';
import type { Clock, SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';
import type { CopyWorkspace } from './workspace.ts';

/** What the plan is read from: the plan as last built, the copy that knows who asks, the team's day, the shared settings. */
interface ReadingSources {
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
interface PlanFound extends Built {
  readonly problems: readonly Problem[];
}

/** The plan and its problems, with what the filter did when there was one. */
interface PlanRead extends PlanFound {
  readonly filter?: Narrowed;
}

/** What a refresh came to: when the tasks were read, how many there are, what changed since the reading before. */
interface RefreshSummary {
  readonly readAt: string;
  readonly items: number;
  readonly sinceLastRead: ItemChanges;
  readonly notes: readonly string[];
  readonly problemCount: number;
}

/** The sources of one workspace's plan, over whichever workspace the copy holds at each read. */
export function planSources(of: {
  readonly plan: PlanService;
  readonly workspace: CopyWorkspace;
  readonly settings: SettingsStore;
}): RefreshSources {
  return { plans: of.plan, copy: of.workspace, clock: heldClock(of.workspace), settings: of.settings };
}

/** The built plan as the viewer may see it, with the problems found in that. */
async function foundFor({ clock, settings }: ReadingSources, built: Built, viewer: Viewer): Promise<PlanFound> {
  const seen = builtSeen(built, viewer);
  const kept = (await settings.read())?.settings ?? null;
  return { ...seen, problems: problemsSeen(seen.plan, viewer, { today: clock.today(), settings: kept }) };
}

/** The plan as last built, as the one asking may see it, with only what they ask for; the whole of it for no filter. */
export async function readPlan(sources: ReadingSources, ask: PlanAsk, asker: Asker): Promise<PlanRead> {
  const viewer = await viewerOf(sources.copy, asker);
  const { problems, ...built } = await foundFor(sources, await sources.plans.last(), viewer);
  if (!isFiltering(ask)) return { ...built, problems };
  const today = sources.clock.today();
  const { filter, ...asked } = builtAsked(built, ask, { me: viewer.person, today });
  const kept = keptProblems(problems, asked.plan, [filter.applied, today]);
  const leftOut = { ...filter.leftOut, problems: problems.length - kept.length };
  return { ...asked, problems: kept, filter: { ...filter, leftOut } };
}

/** Pull the tasks again: the plan rebuilt and its problems, as the one asking may see them. */
export async function refreshPlan(sources: RefreshSources, asker: Asker): Promise<PlanFound> {
  return foundFor(sources, await sources.plans.refresh(), await viewerOf(sources.copy, asker));
}

/** Pull the tasks again and sum up what came, among what the one asking may see. */
export async function refreshSummary(sources: RefreshSources, asker: Asker): Promise<RefreshSummary> {
  const held = await sources.plans.last();
  const pulled = await sources.plans.refresh();
  const viewer = await viewerOf(sources.copy, asker);
  const { plan, notes, problems } = await foundFor(sources, pulled, viewer);
  return {
    readAt: plan.asOf,
    items: plan.items.length,
    sinceLastRead: itemChanges(planSeen(held.plan, viewer).items, plan.items),
    notes,
    problemCount: problems.length,
  };
}
