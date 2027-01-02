// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Deciding about the problems, for the page and for an agent: a check switched off, a problem that is not one, a mark
 * on a task.
 *
 * @remarks
 * Each is judged on the plan as the one deciding sees it now, and kept for everybody.
 *
 * @security one who decides - a problem, a project or a task they do not see is not there for them, and the facts a
 *   problem rests on are read here, never taken from what was sent
 */
import {
  factsOfProblem,
  openProblems,
  type Change,
  type CheckAction,
  type CheckChange,
  type CheckDecision,
  type Dismissal,
  type DismissalChange,
  type ItemMark,
  type MarkChange,
} from '@vikha/domain';
import { ConflictError } from '../domain/conflict.ts';
import {
  checkDecided,
  checkShown,
  markDecided,
  problemDecided,
  problemShown,
  type Deciding,
  type ProblemDecided,
} from '../domain/deciding.ts';
import { keysNow, problemIdNow } from '../domain/keysNow.ts';
import { itemCalled } from '../domain/taskSaid.ts';
import { viewerOf, type SavingAsker } from './author.ts';
import { heldClock } from './copyParts.ts';
import { NotFoundError } from './money.ts';
import { planToSave } from './planAsked.ts';
import { foundFor, planSources, type PlanFound, type ReadingSources } from './planReading.ts';
import type { Clock, DecisionsStore } from './ports.ts';

/** What a decision is judged on and kept in. */
interface DecidingSources extends ReadingSources {
  readonly clock: Clock;
  readonly decisions: DecisionsStore;
}

/** A decision asked for: by whom, and the change that says why. */
interface Asked<C extends Change<string>> {
  readonly asker: SavingAsker;
  readonly change: C;
}

/** A problem spoken of: its id, and the facts it rested on when it was read (none given: as it is now). */
interface ProblemAsked {
  readonly id: string;
  readonly facts?: string | undefined;
}

/** A mark set on a task or taken off it. */
export interface MarkAsked {
  readonly key: string;
  readonly mark: ItemMark;
  readonly on: boolean;
}

/** The sources of one workspace's decisions, over whichever workspace the copy holds at each. */
export function decidingSources(
  of: Parameters<typeof planSources>[0] & { readonly decisions: DecisionsStore },
): DecidingSources {
  return { ...planSources(of), clock: heldClock(of.workspace), decisions: of.decisions };
}

/** The plan as the one asking sees it, and what their decision is judged by. */
async function judged<A extends string>(
  sources: DecidingSources,
  { asker, change }: Asked<Change<A>>,
): Promise<readonly [PlanFound, Deciding<A>]> {
  const { built, saver } = await planToSave(sources.plans, asker);
  const people = new Set(built.plan.people.map(({ id }) => id));
  const deciding = { change, rights: saver.rights, people, at: sources.clock.minute() };
  return [await foundFor(sources, built, await viewerOf(sources.copy, saver)), deciding];
}

/**
 * Switch a check off, on again, or keep it, for a project or (null) the whole workspace; returns the decision.
 *
 * @throws NotFoundError for a project the person does not see, DecisionRefusedError, OutOfReachError or RefusedError.
 */
export async function decideCheck(
  sources: DecidingSources,
  asked: Pick<CheckDecision, 'rule' | 'project'>,
  by: Asked<CheckChange>,
): Promise<CheckDecision> {
  const [{ plan }, deciding] = await judged<CheckAction>(sources, by);
  const { project } = asked;
  if (project !== null && !plan.projects.some(({ id }) => id === project)) throw new NotFoundError(project);
  const decided = checkDecided(asked, deciding);
  await sources.decisions.keepCheck(decided);
  return checkShown(decided);
}

/**
 * The problem to say is not one: as found now among those the person sees.
 *
 * @throws NotFoundError when it is not there; ConflictError when its facts are not those the person read.
 */
function problemNow({ problems }: PlanFound, { id, facts }: ProblemAsked): Omit<ProblemDecided, 'entry'> {
  const problem = problems.find((one) => one.id === id);
  if (problem === undefined) throw new NotFoundError(id);
  const now = factsOfProblem(problem);
  if (facts !== undefined && facts !== now) {
    throw new ConflictError('This problem changed since you opened it. Look at it again, then decide.');
  }
  return { id, rule: problem.rule, project: problem.project ?? null, facts: now };
}

/**
 * The problem said not to be one, to take back: as it was decided last.
 *
 * @throws NotFoundError when no problem the person sees is kept off the list by that.
 */
function problemGone({ plan, problems }: PlanFound, { id }: ProblemAsked): Omit<ProblemDecided, 'entry'> {
  const { dismissed = [] } = plan;
  const said = dismissed.filter((one) => one.id === id).at(-1);
  const isGone =
    problems.some((one) => one.id === id) && !openProblems(problems, { dismissed }).some((one) => one.id === id);
  if (said === undefined || !isGone) throw new NotFoundError(id);
  return { id, rule: said.rule, project: said.project, facts: said.facts };
}

/**
 * Say that a problem is not one, with the reason, or take that back; returns the decision.
 *
 * @throws NotFoundError for a problem the person does not see, ConflictError when it changed since they read it,
 * DecisionRefusedError, OutOfReachError or RefusedError.
 */
export async function decideProblem(
  sources: DecidingSources,
  asked: ProblemAsked,
  by: Asked<DismissalChange>,
): Promise<Dismissal> {
  const [found, deciding] = await judged(sources, by);
  const about = { ...asked, id: problemIdNow(asked.id, keysNow(found.plan.items)) };
  const problem = by.change.action === 'problem.return' ? problemGone(found, about) : problemNow(found, about);
  const decided = problemDecided(problem, deciding);
  await sources.decisions.keepProblem(decided);
  return problemShown(decided);
}

/**
 * Set a mark on a task, called by a key it has or had, or take it off, so that a check leaves the task alone; returns
 * the mark, by the key it has.
 *
 * @throws NotFoundError for a task the person does not see, DecisionRefusedError or RefusedError.
 */
export async function markItem(sources: DecidingSources, asked: MarkAsked, by: Asked<MarkChange>): Promise<MarkAsked> {
  const [{ plan }, deciding] = await judged(sources, by);
  const item = itemCalled(plan.items, asked.key);
  if (item === undefined) throw new NotFoundError(asked.key);
  await sources.decisions.keepMark(markDecided(item, asked, deciding));
  return { ...asked, key: item.key };
}
