// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changing the priorities of the workspace's tasks, one change at a time, and giving a project the ones it works with;
 * the tasks that get another one are moved with the change.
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
import { NotFoundError } from './money.ts';
import type { PriorityChanging, WorkStore } from './ports.ts';
import type { PlanService } from './refresh.ts';
import { countedAfter, ledBy, type AgentChanger, type ListsCounted, type WorkChanger } from './work.ts';

/** What the priorities are kept in, and the plan, whose tasks have them. */
interface PrioritySources {
  readonly work: Pick<WorkStore, 'rank'>;
  readonly plan: Pick<PlanService, 'last' | 'rebuiltAfter'>;
}

/** Keep one change of the priorities, the plan drawn by them from then on; the lists after it. */
async function kept(
  { work, plan }: PrioritySources,
  change: PriorityChanging,
  { by, comment, moving, isExample = false }: WorkChanger,
): Promise<RankedWork> {
  const why = { by: by.toLowerCase(), comment, moving, isExample };
  return listsOf(await plan.rebuiltAfter(() => work.rank(change, why)));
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
  refuseUnlessRanked(changer.rights);
  return kept(sources, (held, id) => prioritiesChanged(held, asked, id), changer);
}

/**
 * Make the change of the priorities an agent says in words; the lists after it, counted.
 *
 * @throws as {@link changePriorities}; RefusedError with what there is for a name nothing has, or with how many tasks
 *   wait for the person's answer.
 */
export async function changeSaidPriorities(
  sources: PrioritySources,
  said: PrioritySaid,
  changer: AgentChanger,
): Promise<ListsCounted> {
  refuseUnlessRanked(changer.rights);
  const change: PriorityChanging = (held, id) => ledBy(prioritySaid(held, said, id), changer.lead);
  return countedAfter(sources.plan, await kept(sources, change, changer), changer.rights);
}

/** The project of the plan with this id. */
function projectIn({ projects }: GanttPlan, id: string): GanttProject {
  const project = projects.find((one) => one.id === id);
  if (project === undefined) throw new NotFoundError(id);
  return project;
}

/**
 * The project as whoever gives it its priorities sees it.
 *
 * @throws NotFoundError when they see none with this id; what {@link refuseGiving} throws.
 */
async function givenTo({ plan }: PrioritySources, id: string, rights: Rights): Promise<GivenTo> {
  if (!rights.sees(id)) throw new NotFoundError(id);
  const project = projectIn((await plan.last()).plan, id);
  refuseGiving(rights, project);
  const isSeen = ({ draft }: OwnTask): boolean => isItemWhole(rights, { ...draft, invoice: false });
  return { id, name: project.name, isSeen };
}

/** What a project is given, made to what is held then: as the page sends it, or as an agent says it. */
interface GivingAsked {
  readonly project: string;
  readonly asked: (held: PrioritiesHeld, to: GivenTo) => Giving;
}

/**
 * Give a project the priorities it works with, or all of them again; it as the plan shows it from then on.
 *
 * @throws NotFoundError for a project they do not see, and for one that is gone when the choice is kept;
 *   LackingRightError, RefusedError, PriorityRefusedError or ListChangedError, nothing kept.
 */
export async function givePriorities(
  sources: PrioritySources,
  { project, asked }: GivingAsked,
  changer: WorkChanger & Partial<AgentChanger>,
): Promise<ProjectShown> {
  const to = await givenTo(sources, project, changer.rights);
  const change: PriorityChanging = (held) => {
    if (!held.projects.has(project)) throw new NotFoundError(project);
    return ledBy(choiceGiven(held, asked(held, to), to), changer.lead ?? '');
  };
  await kept(sources, change, changer);
  return without(projectIn((await sources.plan.last()).plan, project), ['priority', 'team']);
}
