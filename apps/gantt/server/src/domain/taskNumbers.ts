// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How the tasks kept in Vikha are numbered: each start of their keys has a counter, and the next task of a project
 * takes the next number under the project's key, or under the workspace's own start when the project has none.
 *
 * @invariant a number once given under a start is never given again: a counter only goes up, and a project that takes
 *   a start another used before goes on from its counter
 */
import type { TasksHeld } from './ownTasks.ts';
import { startsHeld, type TaskKeys } from './projectKeys.ts';
import { prefixFor, prefixOf } from './taskPrefix.ts';

/** How far the numbers under one start went. */
export interface StartCounter {
  readonly prefix: string;
  /** The number the next task takes. */
  readonly next: number;
  /** Whether it is the workspace's own start, for the tasks of projects with no key. */
  readonly isShared: boolean;
}

/** What the keys are made beside: the workspace's address, and the starts its tracker's projects have. */
export interface KeysBeside {
  readonly address: string;
  readonly tracker: ReadonlySet<string>;
}

/** The counters kept, and the tasks held now. */
interface CountedOver {
  readonly counters: readonly StartCounter[];
  readonly held: Pick<TasksHeld, 'tasks' | 'projects'>;
}

/** The counter of this start, gone on from if it was ever used. */
export function counterOf(counters: readonly StartCounter[], prefix: string, isShared: boolean): StartCounter {
  return { prefix, next: counters.find((one) => one.prefix === prefix)?.next ?? 1, isShared };
}

/**
 * The counter the next task of this project is numbered by.
 *
 * @remarks
 * A project from before with a code that is a key starts to number by it here, unless other tasks are called so.
 */
export function counterFor(
  { counters, held }: CountedOver,
  project: string | null,
  { address, tracker }: KeysBeside,
): StartCounter {
  const key = project === null ? null : (held.projects.get(project) ?? null);
  const starts = startsHeld(held.tasks.map((task) => ({ ...task, project: task.draft.project })));
  if (key !== null) {
    const isCounted = counters.some(({ prefix, isShared }) => prefix === key && !isShared);
    const isOthers = tracker.has(key) || starts.some((one) => one.start === key && one.project !== project);
    if (isCounted || !isOthers) return counterOf(counters, key, false);
  }
  const shared = counters.find(({ isShared }) => isShared);
  if (shared !== undefined) return shared;
  const taken = new Set([...tracker, ...starts.map(({ start }) => start), ...held.projects.values()]);
  return counterOf(counters, prefixFor(address, taken), true);
}

/** Each of these tasks with the key it is called by from now on, and the counter after them. */
interface KeysGiven<Task> {
  readonly called: readonly (readonly [Task, string])[];
  readonly counter: StartCounter;
}

/** The key of this number of the counter. */
function keyOf({ prefix }: StartCounter, number: number): string {
  return `${prefix}-${String(number)}`;
}

/** The next key of this counter, and the counter after it. */
export function keyNext(counter: StartCounter): { readonly key: string; readonly counter: StartCounter } {
  return { key: keyOf(counter, counter.next), counter: { ...counter, next: counter.next + 1 } };
}

/** These tasks called by the next keys of this counter, in their order. */
export function keysNext<Task>(counter: StartCounter, tasks: readonly Task[]): KeysGiven<Task> {
  const called = tasks.map((task, place) => [task, keyOf(counter, counter.next + place)] as const);
  return { called, counter: { ...counter, next: counter.next + tasks.length } };
}

/** The number of a key. */
function numberOf(key: string): number {
  return Number(key.slice(key.lastIndexOf('-') + 1));
}

/** The number the task keeps under this counter's start: one it had there, else its own where nobody had it. */
function numberKept({ key, formerKeys }: Required<TaskKeys>, { prefix, next }: StartCounter): number | null {
  const had = [key, ...formerKeys.toReversed()].find((one) => prefixOf(one) === prefix);
  if (had !== undefined) return numberOf(had);
  const number = numberOf(key);
  return number >= next ? number : null;
}

/**
 * The keys these tasks of one project get under the start it takes, in their order: each keeps its number where no
 * other task has or had it there, and takes the next one otherwise.
 */
export function renumbered<Task extends Required<TaskKeys>>(
  tasks: readonly Task[],
  counter: StartCounter,
): KeysGiven<Task> {
  const taken = new Set<number>();
  const kept = tasks.map((task) => {
    const number = numberKept(task, counter);
    if (number === null || taken.has(number)) return [task, null] as const;
    taken.add(number);
    return [task, number] as const;
  });
  let next = Math.max(counter.next, ...[...taken].map((number) => number + 1));
  const called = kept.map(([task, number]) => [task, keyOf(counter, number ?? next++)] as const);
  return { called, counter: { ...counter, next } };
}
