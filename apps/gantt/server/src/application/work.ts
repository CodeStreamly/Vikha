// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Changing the statuses and types of the workspace's tasks, one change at a time. */
import type { GanttPlan, WorkAsked } from '@vikha/domain';
import { workChanged } from '../domain/changingWork.ts';
import { listsOf, type RankedWork } from '../domain/keptWork.ts';
import { prioritiesCounted, type CountedPriorities } from '../domain/priorityCounts.ts';
import type { Rights } from '../domain/rights.ts';
import { planSeen } from '../domain/seen.ts';
import { withItemsSeen } from '../domain/seenItems.ts';
import { refuseUnlessWhole } from '../domain/wholeWorkspace.ts';
import { tasksHaving, type HavingAsked, type TasksHaving } from '../domain/tasksHaving.ts';
import { workCounted, type CountedWork } from '../domain/workCounts.ts';
import { workSaid, type WorkSaid } from '../domain/workSaid.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import { NotFoundError } from './money.ts';
import type { WorkChanging, WorkReason, WorkStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** Who makes the change, by their email, and why, with their rights. */
export interface WorkChanger extends WorkReason {
  readonly rights: Rights;
}

/** An agent's change: the words before its line in the history say whose agent made it. */
export interface AgentChanger extends WorkChanger {
  readonly lead: string;
}

/** The lists as an agent reads them, with how many tasks have each entry; a client's without the priorities. */
export type ListsCounted = CountedWork & Partial<CountedPriorities>;

/** The lists over the tasks and the projects of the plan that the person asking sees. */
function listsCounted(lists: RankedWork, seen: GanttPlan): ListsCounted {
  return { ...workCounted(lists, seen.items), ...prioritiesCounted(lists, seen) };
}

/** The lists after a change an agent made, over the plan as its person sees it with the change. */
export async function countedAfter(
  plan: Pick<PlanService, 'last'>,
  lists: RankedWork,
  rights: Rights,
): Promise<ListsCounted> {
  return listsCounted(lists, withItemsSeen((await plan.last()).plan, rights));
}

/** What the history says of an agent's change: whose agent made it, then what it was. */
export function ledBy<Changed extends { readonly summary: string | null }>(changed: Changed, lead: string): Changed {
  return { ...changed, summary: changed.summary === null ? null : `${lead}${changed.summary}` };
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
 * @throws ElsewhereError for one who does not; what the change throws, nothing kept.
 */
async function kept(
  { work, plan }: WorkSources,
  change: WorkChanging,
  { rights, ...why }: WorkChanger,
): Promise<RankedWork> {
  refuseUnlessWhole(rights);
  return listsOf(await plan.rebuiltAfter(() => work.change(change, why)));
}

/**
 * Add, change or remove one status or type; the lists after it.
 *
 * @throws ElsewhereError for one who does not see every project; WorkRefusedError, ConflictError or RefusedError,
 *   nothing kept.
 */
export function changeWork(sources: WorkSources, asked: WorkAsked, changer: WorkChanger): Promise<RankedWork> {
  const by = changer.by.toLowerCase();
  return kept(sources, (held, id) => workChanged(held, asked, id), { ...changer, by });
}

/** What is read of the lists: their store, the plan their tasks are on, and the copy, which tells who asks. */
interface ReadSources extends Pick<WorkSources, 'work'> {
  readonly plan: Pick<PlanService, 'last'>;
  readonly workspace: AuthoredCopy;
}

/**
 * The lists as they are kept now, with how many tasks each entry has among those the one asking sees.
 *
 * @security the workspace's priorities - a client is told neither the list nor what a project chose of it
 */
export async function readWork({ work, plan, workspace }: ReadSources, asker: Asker): Promise<ListsCounted> {
  const seen = planSeen((await plan.last()).plan, await viewerOf(workspace, asker));
  const lists = await work.read();
  return asker.rights.isClient ? workCounted(lists, seen.items) : listsCounted(listsOf(lists), seen);
}

/**
 * The tasks that have the entry asked, among those the one asking sees whole, a page of them.
 *
 * @throws NotFoundError for a project they do not see; RefusedError when nothing in the list is called so.
 */
export async function readHaving(
  { work, plan, workspace }: ReadSources,
  asker: Asker,
  asked: HavingAsked,
): Promise<TasksHaving> {
  const { items, projects } = planSeen((await plan.last()).plan, await viewerOf(workspace, asker));
  const { project } = asked;
  if (project !== null && !projects.some(({ id }) => id === project)) throw new NotFoundError(project);
  const own = new Set(projects.filter((one) => one.own === true).map(({ id }) => id));
  return tasksHaving(listsOf(await work.read()), { items, own }, asked);
}

/**
 * Make the change an agent says in words to the lists as they are held then; the lists after it, counted.
 *
 * @throws ElsewhereError for one who does not see every project; WorkRefusedError or RefusedError, nothing kept.
 */
export async function changeSaidWork(
  sources: WorkSources,
  said: WorkSaid,
  { lead, ...changer }: AgentChanger,
): Promise<ListsCounted> {
  const { rights } = changer;
  refuseUnlessWhole(rights);
  const { plan } = await sources.plan.last();
  const { items } = plan;
  const seen = withItemsSeen(plan, rights).items;
  const change: WorkChanging = (held, id) => ledBy(workSaid(held, said, { items, seen, id }), lead);
  const lists = await kept(sources, change, changer);
  return countedAfter(sources.plan, lists, rights);
}
