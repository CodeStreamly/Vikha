// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of the workspace's priorities a project works with, given to it: the choice after it, its line in the
 * workspace's history, and what the project's tasks get in place of each one left out.
 *
 * @security the tasks of a priority left out - only those the person sees are counted against the number they were told,
 *   and one they do not see gets the same, so no refusal tells of it
 */
import {
  canonical,
  choiceProblem,
  choiceTrimmed,
  type GanttProject,
  type PriorityChoice,
  type PriorityGiving,
  type PriorityMove,
  type WorkPriorities,
} from '@vikha/domain';
import { isShown, refuseLacking, tasksAnswered, type AnsweredTask, type Marked } from './answeredTasks.ts';
import {
  CHANGED,
  KEEPING,
  named,
  namedAll,
  type Getting,
  type PrioritiesChanged,
  type PrioritiesHeld,
} from './changingPriorities.ts';
import { ListChangedError } from './conflict.ts';
import type { KeptWork } from './keptWork.ts';
import { LackingRightError, PRIORITIES_GIVEN } from './needs.ts';
import type { OwnTask } from './ownTasks.ts';
import { PriorityRefusedError } from './priorityRefusals.ts';
import { RefusedError } from './recording.ts';
import type { Rights } from './rights.ts';

/** Where the tasks of one priority left out go, as a person or an agent says it. */
export type Move = PriorityMove & Marked;

/** A project given its priorities, as a person or an agent asks it. */
export interface Giving extends Omit<PriorityGiving, 'moves'> {
  readonly moves: readonly Move[];
}

/** The project the priorities are given to, and which tasks whoever gives them sees. */
export interface GivenTo {
  readonly id: string;
  readonly name: string;
  /** Whether they see the task whole. */
  readonly isSeen: (task: OwnTask) => boolean;
}

/** Why a project read from a tracker is given none. */
const TRACKERS = 'Its tasks are read from a tracker with the priorities it has there: it chooses none here';

/**
 * Refuses one who may not change all that has a priority in the project, and a project read from a tracker.
 *
 * @security the priorities a project works with - every task of it may get another one, so it takes the right to change
 *   its plan, everybody's tasks of it and its issues
 *
 * @throws LackingRightError or RefusedError.
 */
export function refuseGiving(rights: Rights, { id, own }: Pick<GanttProject, 'id' | 'own'>): void {
  const isTheirs =
    rights.may('plan', 'change', id) && rights.mayOthers('tasks', 'change', id) && rights.may('risks', 'change', id);
  if (!isTheirs) throw new LackingRightError(PRIORITIES_GIVEN);
  if (own !== true) throw new RefusedError(TRACKERS);
}

/**
 * The choice as it is kept.
 *
 * @throws PriorityRefusedError when it holds none, or a note that is too long; ListChangedError when it names one that
 *   is no more.
 */
function chosen(work: WorkPriorities, choice: PriorityChoice): PriorityChoice {
  const wrong = choiceProblem(choice);
  if (wrong !== null) throw new PriorityRefusedError(wrong.field, wrong.kind);
  const isGone = (id: string): boolean => !work.priorities.some((one) => one.id === id);
  if (choice.ids.some(isGone)) throw new ListChangedError(CHANGED);
  return choiceTrimmed(work, choice);
}

/** The project's tasks with this priority that whoever gives it its priorities sees. */
export function seenWith({ tasks }: PrioritiesHeld, { id, isSeen }: GivenTo, priority: string): OwnTask[] {
  return tasks.filter((task) => task.draft.project === id && task.draft.priority === priority && isSeen(task));
}

/** The moves asked, and the priorities the project is to work with. */
type Moves = Pick<Giving, 'moves'> & Pick<PriorityChoice, 'ids'>;

/** The refusal of a choice made on what is held no longer. */
const changedSince = (): ListChangedError => new ListChangedError(CHANGED);

/** Refuses moves that are not of exactly the priorities left out, or go to one the project works with no more. */
function refuseMoves({ priorities }: WorkPriorities, { moves, ids }: Moves): void {
  const left = priorities.map((one) => one.id).filter((one) => !ids.includes(one));
  const isEachSaid = canonical(moves.map(({ from }) => from).toSorted()) === canonical(left.toSorted());
  if (!isEachSaid || !moves.every((move) => ids.includes(move.to))) throw changedSince();
}

/**
 * The tasks of one priority left out that the person sees, each with what it gets.
 *
 * @throws ListChangedError when they are other tasks than were told, or an answer of one is no more.
 */
function answersFor(held: PrioritiesHeld, move: Move, to: GivenTo): readonly AnsweredTask[] {
  const having = seenWith(held, to, move.from);
  const answered = tasksAnswered(having, move, changedSince);
  const isThere = answered.every((one) => held.work.priorities.some(({ id }) => id === one.to));
  if (!isThere || (!isShown(move) && having.length !== move.n)) throw changedSince();
  return answered;
}

/**
 * What each task of the project gets: its own answer, else the one for all that had its priority.
 *
 * @throws ListChangedError as {@link answersFor}; AnswersLackingError with the tasks of every move whose answer the
 *   project is not to work with.
 */
function gettingIn(held: PrioritiesHeld, { moves, ids }: Moves, to: GivenTo): Getting {
  const answered = moves.flatMap((move) => answersFor(held, move, to));
  refuseLacking(answered, (one) => ids.includes(one.to));
  const [own, given] = [
    new Map(answered.map((one) => [one.task, one.to])),
    new Map<string | null, string>(moves.map((move) => [move.from, move.to])),
  ];
  return (task) => {
    const { project, priority } = task.draft;
    return project === to.id ? (own.get(task) ?? given.get(priority) ?? null) : null;
  };
}

/** The choices with this one's in place of what it was; without it when it works with all of them. */
function withChoice({ choices }: KeptWork, project: string, choice: PriorityChoice | null): KeptWork['choices'] {
  const others = [...choices].filter(([id]) => id !== project);
  return new Map(choice === null ? others : [...others, [project, choice]]);
}

/** What the history says of the choice. */
function said(work: WorkPriorities, name: string, choice: PriorityChoice | null): string {
  if (choice === null) return `The project «${name}» works with every priority again`;
  const theirs = namedAll(work, choice.ids);
  return `The project «${name}» works with the priorities ${theirs} now; a new task gets ${named(work, choice.first)}`;
}

/**
 * The lists held with this project given its choice; those as held when it is the one it has.
 *
 * @throws PriorityRefusedError when it may not be kept; ListChangedError when it was made on what is held no longer;
 *   AnswersLackingError with the tasks whose answer the project is not to work with.
 */
export function choiceGiven(held: PrioritiesHeld, asked: Giving, to: GivenTo): PrioritiesChanged {
  const { work } = held;
  const before = work.choices.get(to.id) ?? null;
  if (canonical(before) !== canonical(asked.seen)) throw new ListChangedError(CHANGED);
  const choice = asked.priorities === null ? null : chosen(work, asked.priorities);
  const moves = { moves: asked.moves, ids: choice?.ids ?? work.priorities.map(({ id }) => id) };
  refuseMoves(work, moves);
  const gets = gettingIn(held, moves, to);
  if (canonical(before) === canonical(choice)) return { work, gets: KEEPING, summary: null };
  return {
    work: { ...work, choices: withChoice(work, to.id, choice) },
    gets,
    summary: said(work, to.name, choice),
  };
}
