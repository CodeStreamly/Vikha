// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Changing the statuses and types of the workspace's tasks, one change at a time. */
import type { WorkAsked, WorkLists } from '@vikha/domain';
import { workChanged } from '../domain/changingWork.ts';
import type { Rights } from '../domain/rights.ts';
import { planSeen } from '../domain/seen.ts';
import { withItemsSeen } from '../domain/seenItems.ts';
import { refuseUnlessAllSeen } from '../domain/wholeWorkspace.ts';
import { workCounted, type CountedWork } from '../domain/workCounts.ts';
import { workSaid, type WorkSaid } from '../domain/workSaid.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import type { WorkChanging, WorkReason, WorkStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** Who makes the change, by their email, and why, with their rights. */
interface WorkChanger extends WorkReason {
  readonly rights: Rights;
}

/** An agent's change: the words before its line in the history say whose agent made it. */
interface AgentChanger extends WorkChanger {
  readonly lead: string;
}

/** What the lists are kept in, and the plan, whose tasks stand in them. */
interface WorkSources {
  readonly work: WorkStore;
  readonly plan: Pick<PlanService, 'last' | 'rebuiltAfter'>;
}

/**
 * Keep one change to the lists, the plan's tasks drawn by them from then on; the lists after it.
 *
 * @security the workspace's statuses and types - every project's tasks stand in them, so they are changed only by a
 *   person who sees every project
 *
 * @throws OutOfReachError for one who does not; what the change throws, nothing kept.
 */
async function kept(
  { work, plan }: WorkSources,
  change: WorkChanging,
  { rights, ...why }: WorkChanger,
): Promise<WorkLists> {
  refuseUnlessAllSeen(rights, "changes the workspace's settings");
  return plan.rebuiltAfter(() => work.change(change, why));
}

/**
 * Add, change or remove one status or type; the lists after it.
 *
 * @throws OutOfReachError for one who does not see every project; WorkRefusedError, ConflictError or RefusedError,
 *   nothing kept.
 */
export function changeWork(sources: WorkSources, asked: WorkAsked, changer: WorkChanger): Promise<WorkLists> {
  const by = changer.by.toLowerCase();
  return kept(sources, (held, id) => workChanged(held, asked, id), { ...changer, by });
}

/** The lists as they are kept now, with how many tasks each entry has among those the one asking sees. */
export async function readWork(
  {
    work,
    plan,
    workspace,
  }: Omit<WorkSources, 'plan'> & {
    readonly plan: Pick<PlanService, 'last'>;
    readonly workspace: AuthoredCopy;
  },
  asker: Asker,
): Promise<CountedWork> {
  const seen = planSeen((await plan.last()).plan, await viewerOf(workspace, asker));
  return workCounted(await work.read(), seen.items);
}

/**
 * Make the change an agent says in words to the lists as they are held then; the lists after it, counted.
 *
 * @throws OutOfReachError for one who does not see every project; WorkRefusedError or RefusedError, nothing kept.
 */
export async function changeSaidWork(
  sources: WorkSources,
  said: WorkSaid,
  { lead, ...changer }: AgentChanger,
): Promise<CountedWork> {
  const { plan } = await sources.plan.last();
  const { items } = plan;
  const seen = withItemsSeen(plan, changer.rights).items;
  const change: WorkChanging = (held, id) => {
    const changed = workSaid(held, said, { items, seen, id });
    return { ...changed, summary: changed.summary === null ? null : `${lead}${changed.summary}` };
  };
  const lists = await kept(sources, change, changer);
  return workCounted(lists, withItemsSeen((await sources.plan.last()).plan, changer.rights).items);
}
