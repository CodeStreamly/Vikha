// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Changing the statuses and types of the workspace's tasks, one change at a time. */
import type { WorkAsked } from '@vikha/domain';
import { workChanged } from '../domain/changingWork.ts';
import { listsOf, type RankedWork } from '../domain/keptWork.ts';
import { HAVING_SEEN, isMet, LackingRightError } from '../domain/needs.ts';
import { prioritiesCounted, type CountedPriorities } from '../domain/priorityCounts.ts';
import { projectNamed } from '../domain/projects.ts';
import { withItemsSeen } from '../domain/seenItems.ts';
import { refuseUnlessWhole } from '../domain/wholeWorkspace.ts';
import { tasksHaving, type HavingAsked, type TasksHaving } from '../domain/tasksHaving.ts';
import { workCounted, type CountedWork } from '../domain/workCounts.ts';
import { workSaid, type WorkSaid } from '../domain/workSaid.ts';
import { afterKept } from './afterSave.ts';
import type { ReadingAsker, Saver } from './author.ts';
import { NotFoundError } from './money.ts';
import { planSeenBy, type PlanOfCopy, type PlanSeen } from './planAsked.ts';
import type { WorkChanging, WorkReason, WorkStore } from './ports.ts';
import type { PlanAtHand, PlanService } from './refresh.ts';

/** Who makes the change, by their email, and why. */
export interface WorkChanger extends WorkReason, Saver {}

/** An agent's change: the words before its line in the history say whose agent made it, and whom the tasks are counted for. */
export interface AgentChanger extends WorkChanger {
  readonly lead: string;
  readonly reader: ReadingAsker;
}

/** The lists as an agent reads them, with how many tasks have each entry; a client's without the priorities. */
export type ListsCounted = CountedWork & Partial<CountedPriorities>;

/**
 * The lists as somebody is told them: with how many of the tasks they see have each entry.
 *
 * @security the workspace's priorities - a client is told neither the list nor what a project chose of it
 */
export function listsTold(lists: RankedWork, { seen, asker }: PlanSeen): ListsCounted {
  const counted = workCounted(lists, seen.items);
  return asker.rights.isClient ? counted : { ...counted, ...prioritiesCounted(lists, seen) };
}

/** What the history says of an agent's change: whose agent made it, then what it was. */
export function ledBy<Changed extends { readonly summary: string | null }>(changed: Changed, lead: string): Changed {
  return { ...changed, summary: changed.summary === null ? null : `${lead}${changed.summary}` };
}

/** What the lists are kept in, or this part of it alone, and the plan, whose tasks stand in them. */
export interface WorkSources<Part extends keyof WorkStore = keyof WorkStore> {
  readonly work: Pick<WorkStore, Part>;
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
  changing: (atHand: PlanAtHand) => Promise<WorkChanging>,
  { rights, heldStill, ...why }: WorkChanger,
): Promise<RankedWork> {
  refuseUnlessWhole(rights);
  return listsOf(await plan.rebuiltAfter(async (atHand) => work.change(await changing(atHand), why), heldStill));
}

/**
 * Add, change or remove one status or type; the lists after it.
 *
 * @throws ElsewhereError for one who does not see every project; WorkRefusedError, ConflictError or RefusedError,
 *   nothing kept.
 */
export function changeWork(sources: WorkSources, asked: WorkAsked, changer: WorkChanger): Promise<RankedWork> {
  const by = changer.by.toLowerCase();
  const change: WorkChanging = (held, id) => workChanged(held, asked, id);
  return kept(sources, () => Promise.resolve(change), { ...changer, by });
}

/** What is read of the lists: their store, and the plan their tasks are on. */
interface ReadSources extends PlanOfCopy {
  readonly work: Pick<WorkStore, 'read'>;
}

/** The lists as they are kept now, with how many tasks each entry has among those the one asking sees. */
export async function readWork({ work, ...from }: ReadSources, reader: ReadingAsker): Promise<ListsCounted> {
  const told = await planSeenBy(from, reader);
  return listsTold(listsOf(await work.read()), told);
}

/**
 * The tasks that have the entry asked, among those the one asking sees whole, a page of them; the project said by its id
 * or by what it is called.
 *
 * @security which tasks have an entry - told by the right to it held once the plan has come
 *
 * @throws LackingRightError for one who may not change what has the entry; NotFoundError for a project they do not see;
 *   RefusedError when nothing in the list is called so.
 */
export async function readHaving(
  { work, ...from }: ReadSources,
  reader: ReadingAsker,
  asked: HavingAsked,
): Promise<TasksHaving> {
  const { seen, asker } = await planSeenBy(from, reader);
  if (!isMet(asker.rights, HAVING_SEEN)) throw new LackingRightError(HAVING_SEEN);
  const { items, projects } = seen;
  const project = asked.project === null ? null : projectNamed(projects, asked.project);
  if (project === null && asked.project !== null) throw new NotFoundError(asked.project);
  const own = new Set(projects.filter((one) => one.own === true).map(({ id }) => id));
  return tasksHaving(listsOf(await work.read()), { items, own }, { ...asked, project });
}

/**
 * Make the change an agent says in words to the lists as they are held then, over the plan at hand; the lists after it,
 * counted among the tasks its person sees once the plan has come.
 *
 * @remarks
 * The plan is read before the line too, so that what other servers saved is on the one at hand.
 *
 * @throws ElsewhereError for one who does not see every project; WorkRefusedError or RefusedError, nothing kept. Once
 *   it is kept, NoLongerInError when they are let in no more by the time it is answered.
 */
export async function changeSaidWork(
  sources: WorkSources & PlanOfCopy,
  said: WorkSaid,
  { lead, reader, ...changer }: AgentChanger,
): Promise<ListsCounted> {
  await sources.plan.last();
  const changing = async (atHand: PlanAtHand): Promise<WorkChanging> => {
    const plan = await atHand();
    const tasks = { items: plan.items, seen: withItemsSeen(plan, changer.rights).items };
    return (held, id) => ledBy(workSaid(held, said, { ...tasks, id }), lead);
  };
  const lists = await kept(sources, changing, changer);
  return listsTold(lists, await afterKept(() => planSeenBy(sources, reader)));
}
