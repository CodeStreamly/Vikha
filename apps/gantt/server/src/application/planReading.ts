// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reading the plan as last built, whole or only what is asked for, and pulling it again with what that changed.
 *
 * @remarks
 * The plan is narrowed to the asker's rights first and filtered after, so nothing the answer tells, its counts and
 * reasons included, goes beyond them. Overdue is asked on the clock's day, not on the day the plan was built.
 */
import { isFiltering } from '@vikha/domain';
import { itemChanges, type ItemChanges } from '../domain/itemChanges.ts';
import { builtAsked, type Narrowed, type PlanAsk } from '../domain/planAsk.ts';
import { builtSeen, planSeen, type Built } from '../domain/seen.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import type { Clock } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What the plan is read from: the plan as last built, the copy that knows who asks, and the team's day. */
interface ReadingSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
  readonly clock: Pick<Clock, 'today'>;
}

/** What the plan is pulled again from: the plan's service, and the copy that knows who asks. */
interface RefreshSources {
  readonly plans: Pick<PlanService, 'last' | 'refresh'>;
  readonly copy: AuthoredCopy;
}

/** The plan and its problems, with what the filter did when there was one. */
interface PlanRead extends Built {
  readonly filter?: Narrowed;
}

/** What a refresh came to: when the tasks were read, how many there are, what changed since the reading before. */
interface RefreshSummary {
  readonly readAt: string;
  readonly items: number;
  readonly sinceLastRead: ItemChanges;
  readonly notes: readonly string[];
}

/** The plan as last built, as the one asking may see it, with only what they ask for; the whole of it for no filter. */
export async function readPlan(sources: ReadingSources, ask: PlanAsk, asker: Asker): Promise<PlanRead> {
  const viewer = await viewerOf(sources.copy, asker);
  const built = builtSeen(await sources.plans.last(), viewer);
  if (!isFiltering(ask)) return built;
  return builtAsked(built, ask, { me: viewer.person, today: sources.clock.today() });
}

/** Pull the tasks again: the plan rebuilt and its problems, as the one asking may see them. */
export async function refreshPlan({ plans, copy }: RefreshSources, asker: Asker): Promise<Built> {
  return builtSeen(await plans.refresh(), await viewerOf(copy, asker));
}

/** Pull the tasks again and sum up what came, among what the one asking may see. */
export async function refreshSummary({ plans, copy }: RefreshSources, asker: Asker): Promise<RefreshSummary> {
  const held = await plans.last();
  const pulled = await plans.refresh();
  const viewer = await viewerOf(copy, asker);
  const { plan, notes } = builtSeen(pulled, viewer);
  return {
    readAt: plan.asOf,
    items: plan.items.length,
    sinceLastRead: itemChanges(planSeen(held.plan, viewer).items, plan.items),
    notes,
  };
}
