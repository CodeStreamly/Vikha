// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing the priorities of the workspace's tasks, one change at a time, and giving a project the ones it works with;
 * the tasks that get another one are moved with the change.
 *
 * @security whoever changes the priorities, or gives a project its own - only one who sees every task and issue that
 * has one, or may change all that has one in the project, which is not found when they do not see it
 */
import type { GanttPlan, GanttProject, PriorityAsked } from '@vikha/domain';
import { prioritiesChanged, type PrioritiesHeld } from '../domain/changingPriorities.ts';
import { choiceGiven, refuseGiving, type GivenTo, type Giving } from '../domain/givingPriorities.ts';
import { listsOf, type RankedWork } from '../domain/keptWork.ts';
import type { OwnTask } from '../domain/ownTasks.ts';
import type { ProjectShown } from '../domain/projectShown.ts';
import { without } from '../domain/recording.ts';
import type { Rights } from '../domain/rights.ts';
import { prioritySaid, type PrioritySaid } from '../domain/prioritySaid.ts';
import { isItemWhole } from '../domain/seenItems.ts';
import { refuseUnlessRanked } from '../domain/wholeWorkspace.ts';
import { afterKept } from './afterSave.ts';
import { NotFoundError } from './money.ts';
import { planSeenBy, type PlanOfCopy } from './planAsked.ts';
import type { PriorityChanging } from './ports.ts';
import type { PlanAtHand } from './refresh.ts';
import { ledBy, listsTold, type AgentChanger, type ListsCounted, type WorkChanger, type WorkSources } from './work.ts';

/** What the priorities are kept in, and the plan, whose tasks have them. */
type PrioritySources = WorkSources<'rank'>;

/** Keep one change of the priorities, made over the plan at hand, the plan drawn by them from then on; the lists after it. */
async function kept(
  { work, plan }: PrioritySources,
  changing: (atHand: PlanAtHand) => Promise<PriorityChanging>,
  { by, comment, moving, heldStill, isExample = false }: WorkChanger,
): Promise<RankedWork> {
  const why = { by: by.toLowerCase(), comment, moving, isExample };
  return listsOf(await plan.rebuiltAfter(async (atHand) => work.rank(await changing(atHand), why), heldStill));
}

/**
 * Keep one change of the workspace's own priorities, by who may make it; the lists after it.
 *
 * @throws as {@link refuseUnlessRanked}, and what the change throws, nothing kept.
 */
async function listKept(sources: PrioritySources, change: PriorityChanging, changer: WorkChanger): Promise<RankedWork> {
  refuseUnlessRanked(changer.rights);
  return kept(sources, () => Promise.resolve(change), changer);
}

/**
 * Add, change, move or remove one of the workspace's priorities; the lists after it.
 *
 * @throws ElsewhereError for one who does not see everything that has a priority, before any of it is read;
 *   PriorityRefusedError, PriorityStuckError or a ConflictError, nothing kept.
 */
export async function changePriorities(
  sources: PrioritySources,
  asked: PriorityAsked,
  changer: WorkChanger,
): Promise<RankedWork> {
  return listKept(sources, (held, id) => prioritiesChanged(held, asked, id), changer);
}

/**
 * Make the change of the priorities an agent says in words; the lists after it, counted among the tasks its person sees
 * once the plan has come.
 *
 * @throws as {@link changePriorities}; RefusedError with what there is for a name nothing has, or with how many tasks
 *   wait for the person's answer. Once it is kept, NoLongerInError when they are let in no more by the time it is
 *   answered.
 */
export async function changeSaidPriorities(
  sources: PrioritySources & PlanOfCopy,
  said: PrioritySaid,
  changer: AgentChanger,
): Promise<ListsCounted> {
  const lists = await listKept(sources, (held, id) => ledBy(prioritySaid(held, said, id), changer.lead), changer);
  return listsTold(lists, await afterKept(() => planSeenBy(sources, changer.reader)));
}

/** The project of the plan with this id. */
function projectIn({ projects }: GanttPlan, id: string): GanttProject {
  const project = projects.find((one) => one.id === id);
  if (project === undefined) throw new NotFoundError(id);
  return project;
}

/**
 * The project of this plan as whoever gives it its priorities sees it.
 *
 * @throws NotFoundError when they see none with this id; what {@link refuseGiving} throws.
 */
function givenTo(plan: GanttPlan, id: string, by: Rights): GivenTo {
  const rights = by.over(plan);
  const project = projectIn(plan, id);
  if (!rights.sees(id)) throw new NotFoundError(id);
  refuseGiving(rights, project);
  const isSeen = ({ draft }: OwnTask): boolean => isItemWhole(rights, { ...draft, invoice: false });
  return { id, name: project.name, isSeen };
}

/** What a project is given, made to what is held then: as the page sends it, or as an agent says it. */
interface GivingAsked {
  readonly project: string;
  readonly asked: (held: PrioritiesHeld, to: GivenTo) => Giving;
}

/** Who gives a project its priorities, and who reads it then; an agent's line says whose agent it is. */
type Giver = WorkChanger & Pick<AgentChanger, 'reader'> & Partial<Pick<AgentChanger, 'lead'>>;

/**
 * Give a project the priorities it works with, or all of them again; it as the plan shows it to whoever gave them once
 * the plan has come.
 *
 * @remarks
 * The plan is read before the line too, so that what other servers saved is on the one at hand.
 *
 * @throws NotFoundError for a project they do not see, and for one that is gone when the choice is kept;
 *   LackingRightError, RefusedError, PriorityRefusedError or ListChangedError, nothing kept. Once it is kept,
 *   NotFoundError or NoLongerInError when they see it, or are let in, no more by the time it is answered.
 */
export async function givePriorities(
  sources: PrioritySources & PlanOfCopy,
  { project, asked }: GivingAsked,
  { lead = '', reader, ...changer }: Giver,
): Promise<ProjectShown> {
  await sources.plan.last();
  const changing = async (atHand: PlanAtHand): Promise<PriorityChanging> => {
    const to = givenTo(await atHand(), project, changer.rights);
    return (held) => {
      if (!held.projects.has(project)) throw new NotFoundError(project);
      return ledBy(choiceGiven(held, asked(held, to), to), lead);
    };
  };
  await kept(sources, changing, changer);
  const { seen } = await afterKept(() => planSeenBy(sources, reader));
  return without(projectIn(seen, project), ['priority', 'team']);
}
