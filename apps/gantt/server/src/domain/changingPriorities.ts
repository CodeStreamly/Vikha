// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of the priorities of a workspace's tasks, made to what is held at that moment, its line in the workspace's
 * history, and what the tasks of a removed one get.
 *
 * @remarks
 * The change carries the entry, or the order, as the page read it: one changed since by somebody else is not changed
 * over. The history names a priority as it was called before, by its word while it has no name. A removed one takes the
 * one named into its place in every project that chose it; a task whose project works with that one no more takes the
 * nearest it has, unless its tasks were shown: then such an answer is refused, since the person can say another.
 */
import {
  canonical,
  choiceWithout,
  fitPriority,
  prioritiesOrdered,
  priorityProblem,
  priorityWith,
  priorityWithout,
  priorityWord,
} from '@vikha/domain';
import type {
  PriorityAdding,
  PriorityAsked,
  PriorityEditing,
  PriorityMoving,
  PriorityRemoving,
  WorkPriorities,
  WorkPriority,
} from '@vikha/domain';
import { apartSaid, isShown, refuseLacking, tasksAnswered, type AnsweredTask, type Marked } from './answeredTasks.ts';
import { EntryChangedError, ListChangedError } from './conflict.ts';
import { choiceOf, prioritiesIn, type KeptWork } from './keptWork.ts';
import type { OwnTask } from './ownTasks.ts';
import { PriorityRefusedError, PriorityStuckError } from './priorityRefusals.ts';

/** What a change of the priorities is made to: the lists, every task kept in Vikha, and its projects. */
export interface PrioritiesHeld {
  readonly work: KeptWork;
  readonly tasks: readonly OwnTask[];
  /** The ids of the projects kept in Vikha. */
  readonly projects: ReadonlySet<string>;
}

/** The priority a task gets with a change; null for one that keeps its own. */
export type Getting = (task: OwnTask) => string | null;

/** The lists after a change of the priorities, what the tasks get, and what the workspace's history says of it. */
export interface PrioritiesChanged {
  readonly work: KeptWork;
  readonly gets: Getting;
  /** Every difference the change made, in one line; null when it made none. */
  readonly summary: string | null;
}

/** What changed under a change of the priorities, as its refusal says it. */
export const CHANGED = 'The priorities, or the tasks that have them,';

/** A removal, as a person or an agent asks it. */
type Removing = PriorityRemoving & Marked;

/** Every task keeps the priority it has. */
export const KEEPING: Getting = () => null;

/** A priority as the history names it. */
export function named(work: WorkPriorities, id: string): string {
  return `«${priorityWord(work, id)}»`;
}

/** How many priorities one line of the history names: with the longest names it stays far below what a line may hold. */
const NAMED_AT_MOST = 10;

/** Priorities as one line of the history names them: the first of them, and how many more there are. */
export function namedAll(work: WorkPriorities, ids: readonly string[]): string {
  const said = ids.slice(0, NAMED_AT_MOST).map((id) => named(work, id));
  const more = ids.length - said.length;
  return `${said.join(', ')}${more === 0 ? '' : ` and ${String(more)} more`}`;
}

/**
 * The priorities with this one kept.
 *
 * @throws PriorityRefusedError when its name or its note may not be.
 */
function kept(work: KeptWork, entry: WorkPriority, isFirst: boolean): KeptWork {
  const { name, note } = priorityProblem(work, entry);
  if (name !== undefined) throw new PriorityRefusedError('name', name);
  if (note !== undefined) throw new PriorityRefusedError('note', note);
  return { ...work, ...priorityWith(work, entry, isFirst) };
}

/** What a new task gets from now on, as the history says it; nothing when it gets what it did. */
function firstSaid(before: WorkPriorities, after: WorkPriorities): string[] {
  return before.priority === after.priority ? [] : ['a new task gets it now'];
}

/** A sentence of the history and what it says more, if anything. */
function line(said: string, more: readonly string[]): string {
  return more.length === 0 ? said : `${said}: ${more.join(', ')}`;
}

/** The priority added at the end, under its new id. */
function added({ work }: PrioritiesHeld, { entry }: PriorityAdding, id: string): PrioritiesChanged {
  const { first: isFirst = false, name, color, note } = entry;
  const after = kept(work, { id, name, color, note }, isFirst);
  return {
    work: after,
    gets: KEEPING,
    summary: line(`Added the priority ${named(after, id)}`, firstSaid(work, after)),
  };
}

/**
 * The priority held under the id of the one read.
 *
 * @throws EntryChangedError with it when it is not as it was read, or is no more.
 */
function asRead({ priorities }: WorkPriorities, was: WorkPriority): WorkPriority {
  const now = priorities.find(({ id }) => id === was.id);
  if (now === undefined || canonical(now) !== canonical(was)) throw new EntryChangedError(now ?? null);
  return now;
}

/** What differs between the priority before and after beside its name, as the history says it. */
function differences(was: WorkPriority, now: WorkPriority | undefined): string[] {
  return [
    ...(was.color === now?.color ? [] : [`it is «${String(now?.color)}» now`]),
    ...(was.note === now?.note ? [] : ['when to choose it is said anew']),
  ];
}

/** The priority changed; the lists as they are held when it is sent as it is held. */
function edited({ work }: PrioritiesHeld, { was, entry }: PriorityEditing): PrioritiesChanged {
  const { id } = asRead(work, was);
  const { first: isFirst = false, name, color, note } = entry;
  const after = kept(work, { id, name, color, note }, isFirst);
  if (canonical(after) === canonical(work)) return { work, gets: KEEPING, summary: null };
  const now = after.priorities.find((one) => one.id === id);
  const isRenamed = now?.name !== was.name;
  const said = isRenamed ? `Renamed the priority ${named(work, id)} to ${named(after, id)}` : undefined;
  const more = [...differences(was, now), ...firstSaid(work, after)];
  return { work: after, gets: KEEPING, summary: line(said ?? `Changed the priority ${named(work, id)}`, more) };
}

/**
 * The priorities in the order asked.
 *
 * @throws ListChangedError when they do not stand as they were read, or the order names one that is no more.
 */
function moved({ work }: PrioritiesHeld, { order, seen }: PriorityMoving): PrioritiesChanged {
  const ids = work.priorities.map(({ id }) => id);
  if (canonical(ids) !== canonical(seen) || order.some((id) => !ids.includes(id))) throw new ListChangedError(CHANGED);
  const after = { ...work, ...prioritiesOrdered(work, order) };
  const now = after.priorities.map(({ id }) => id);
  if (canonical(ids) === canonical(now)) return { work, gets: KEEPING, summary: null };
  return { work: after, gets: KEEPING, summary: `Put the priorities in this order: ${namedAll(work, now)}` };
}

/**
 * The tasks of the priority that goes, each with what it gets.
 *
 * @throws PriorityStuckError for the only priority, and for tasks nobody said an answer for; ListChangedError when they
 *   are other tasks than were told, or what they were told to get is no more.
 */
function answersFor({ work, tasks }: PrioritiesHeld, asked: Removing): readonly AnsweredTask[] {
  const { was, to, n } = asked;
  if (work.priorities.length === 1) throw new PriorityStuckError();
  const having = tasks.filter(({ draft }) => draft.priority === was.id);
  const answered = tasksAnswered(having, asked, (left) => new PriorityStuckError(left));
  const isThere = (one: string): boolean => work.priorities.some(({ id }) => id === one && id !== was.id);
  const isSo = [...(to === null ? [] : [to]), ...answered.map((one) => one.to)].every(isThere);
  if (!isSo || (!isShown(asked) && having.length !== n)) throw new ListChangedError(CHANGED);
  return answered;
}

/**
 * What each task gets once the priority is gone.
 *
 * @throws AnswersLackingError with the tasks, where they were shown, whose project does not work with their answer; with
 *   nobody shown them such a task gets the nearest its project works with.
 */
function gettingIn(after: KeptWork, answered: readonly AnsweredTask[], asked: Removing): Getting {
  if (isShown(asked)) {
    refuseLacking(answered, ({ task: { draft }, to }) =>
      prioritiesIn(after, draft.project).priorities.some(({ id }) => id === to),
    );
  }
  const gets = new Map(
    answered.map(({ task, to }) => [task, fitPriority(after, choiceOf(after, task.draft.project), to)]),
  );
  return (task) => gets.get(task) ?? null;
}

/** The priority removed, its place in every project's choice taken by the one named, and what its tasks get. */
function removed(held: PrioritiesHeld, asked: Removing): PrioritiesChanged {
  const { work } = held;
  const [{ id }, { to }] = [asRead(work, asked.was), asked];
  const answered = answersFor(held, asked);
  const choices = [...work.choices].flatMap(([project, choice]) => {
    const left = choiceWithout(work, choice, { id, to });
    return left === null ? [] : [[project, left] as const];
  });
  const after: KeptWork = { ...work, ...priorityWithout(work, id, to), choices: new Map(choices) };
  const going = to === null ? '' : `; its tasks go to ${named(work, to)}${apartSaid(asked)}`;
  const summary = `Removed the priority ${named(work, id)}${going}`;
  return { work: after, gets: gettingIn(after, answered, asked), summary };
}

/**
 * The lists held with this one change of the priorities made, `id` the id of one it adds.
 *
 * @throws PriorityRefusedError, PriorityStuckError or AnswersLackingError when it may not be made; EntryChangedError or
 *   ListChangedError when it was made on what is held no longer.
 */
export function prioritiesChanged(held: PrioritiesHeld, asked: PriorityAsked & Marked, id: string): PrioritiesChanged {
  if (asked.action === 'priority.add') return added(held, asked, id);
  if (asked.action === 'priority.edit') return edited(held, asked);
  return asked.action === 'priority.move' ? moved(held, asked) : removed(held, asked);
}
