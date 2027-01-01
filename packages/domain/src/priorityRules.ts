// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What may be done to a workspace's priorities and to a project's choice of them, which one a task has, and which it
 * takes where its own is not worked with.
 *
 * @remarks
 * The rules answer with kinds; the page says them in its reader's language. They are the design system's
 * `GanttPriorities`, with the readings of its `GanttWork`.
 */
import type { PriorityChoice, WorkPriorities, WorkPriority } from './priorities.ts';
import { compared, put, trimmedWork } from './workRules.ts';

/** The longest name of a priority, in characters. */
const NAME_MAX = 40;

/** The longest «when to choose it», in characters. */
const NOTE_MAX = 200;

/** The priorities a workspace starts with; each is its own to rename or remove from then on. */
export const USUAL_PRIORITIES: WorkPriorities = {
  priorities: (
    [
      ['high', 'red'],
      ['normal', 'grey'],
      ['low', 'grey'],
    ] as const
  ).map(([id, color]) => ({ id, name: null, color, note: null })),
  priority: 'normal',
};

/** What is wrong with a priority to be kept, by its field; nothing when it may be. */
export interface PriorityProblem {
  readonly name?: 'empty' | 'taken' | 'long';
  readonly note?: 'long';
}

/** What is wrong with a project's choice: it holds none, or words of its own that are too long. */
export type ChoiceProblem =
  { readonly field: 'ids'; readonly kind: 'none' } | { readonly field: 'note'; readonly kind: 'long' };

/** One priority gone from the list, and the one that takes its place where one was named. */
interface PriorityGone {
  readonly id: string;
  readonly to: string | null;
}

/** Whether these words, without the spaces around them, are more characters than this. */
function isLonger(words: string | null, max: number): boolean {
  return words !== null && Array.from(words.trim()).length > max;
}

/** What a priority is called to compare it: its name, or its word while the workspace gave it none. */
function called({ id, name }: Pick<WorkPriority, 'id' | 'name'>): string {
  return compared(name ?? id);
}

/** What is wrong with the name; null when nothing is. */
function nameProblem(
  { priorities }: WorkPriorities,
  { id, name }: { readonly id: string | null; readonly name: string | null },
): 'empty' | 'taken' | 'long' | null {
  if (name === null && USUAL_PRIORITIES.priorities.some((usual) => usual.id === id)) return null;
  if (compared(name) === '') return 'empty';
  if (isLonger(name, NAME_MAX)) return 'long';
  return priorities.some((other) => other.id !== id && called(other) === compared(name)) ? 'taken' : null;
}

/** What is wrong with keeping this priority in the list, in place of the one with its id or as a new one (null). */
export function priorityProblem(
  work: WorkPriorities,
  draft: Pick<WorkPriority, 'name' | 'note'> & { readonly id: string | null },
): PriorityProblem {
  const name = nameProblem(work, draft);
  return { ...(name === null ? {} : { name }), ...(isLonger(draft.note, NOTE_MAX) ? { note: 'long' } : {}) };
}

/** What is wrong with a project's choice; null when nothing is. */
export function choiceProblem({ ids, notes }: PriorityChoice): ChoiceProblem | null {
  if (ids.length === 0) return { field: 'ids', kind: 'none' };
  return Object.values(notes).some((note) => isLonger(note, NOTE_MAX)) ? { field: 'note', kind: 'long' } : null;
}

/** The nearest to a priority: the next one after it, else the closest before it, of those allowed; null when none is. */
export function nearPriority({ priorities }: WorkPriorities, id: string, among?: readonly string[]): string | null {
  const ids = priorities.map((priority) => priority.id);
  const at = ids.indexOf(id);
  if (at < 0) return null;
  const nearest = [...ids.slice(at + 1), ...ids.slice(0, at).reverse()];
  return nearest.find((one) => among?.includes(one) ?? true) ?? null;
}

/**
 * What a project works with: those it chose, in the workspace's order, with its own words where it has them, and the one
 * its new tasks get.
 *
 * @remarks
 * A project that chose none, or none that is still there, works with all of them.
 */
export function prioritiesThere(work: WorkPriorities, choice?: PriorityChoice): WorkPriorities {
  const own = work.priorities.filter(({ id }) => choice?.ids.includes(id) === true);
  const ids = own.map(({ id }) => id);
  const priority = [choice?.first, work.priority, ...ids].find((id) => id !== undefined && ids.includes(id));
  if (priority === undefined) return work;
  return { priorities: own.map((one) => ({ ...one, note: choice?.notes[one.id] ?? one.note })), priority };
}

/** The priority a task has: its own, or the one a new task of its project gets when it has none the workspace knows. */
export function priorityOf(work: WorkPriorities, choice: PriorityChoice | undefined, stored: string | null): string {
  const own = work.priorities.find(({ id }) => id === stored);
  return own?.id ?? prioritiesThere(work, choice).priority;
}

/** The priority a task takes where it comes: its own if the project works with it, else the nearest, else a new one's. */
export function fitPriority(work: WorkPriorities, choice: PriorityChoice | undefined, had: string | null): string {
  const { priorities, priority } = prioritiesThere(work, choice);
  const ids = priorities.map(({ id }) => id);
  if (had === null) return priority;
  return ids.includes(had) ? had : (nearPriority(work, had, ids) ?? priority);
}

/** How a history writes a priority: its name that day, or its word while it has none. */
export function priorityWord({ priorities }: WorkPriorities, id: string): string {
  return priorities.find((one) => one.id === id)?.name ?? id;
}

/** The priorities with this one in place of the one with its id, or at the end; `isFirst` when a new task gets it now. */
export function priorityWith(work: WorkPriorities, entry: WorkPriority, isFirst: boolean): WorkPriorities {
  const { id, name, color, note } = entry;
  const kept = { ...trimmedWork({ id, name }), color, note: trimmedWork({ name: note }).name };
  return { priorities: put(work.priorities, kept), priority: isFirst ? id : work.priority };
}

/** The priorities in this order; one not named keeps its place after the rest. */
export function prioritiesOrdered({ priorities, priority }: WorkPriorities, ids: readonly string[]): WorkPriorities {
  const named = ids.flatMap((id) => priorities.filter((one) => one.id === id));
  return { priorities: [...named, ...priorities.filter(({ id }) => !ids.includes(id))], priority };
}

/** The priorities without this one; a new task that got it gets the one named, or the nearest. */
export function priorityWithout(work: WorkPriorities, id: string, to: string | null): WorkPriorities {
  const next = to ?? nearPriority(work, id);
  return {
    priorities: work.priorities.filter((one) => one.id !== id),
    priority: work.priority === id && next !== null ? next : work.priority,
  };
}

/** A project's choice as it is kept: in the workspace's order, with words only for what it chose and only where said. */
export function choiceTrimmed({ priorities }: WorkPriorities, { ids, first, notes }: PriorityChoice): PriorityChoice {
  const kept = priorities.map(({ id }) => id).filter((id) => ids.includes(id));
  const said = kept.map((id) => [id, (notes[id] ?? '').trim()] as const).filter(([, note]) => note !== '');
  return { ids: kept, first, notes: Object.fromEntries(said) };
}

/** A project's choice once a priority is gone: the one named stands in its place; null when nothing is left of it. */
export function choiceWithout(
  work: WorkPriorities,
  choice: PriorityChoice,
  { id, to }: PriorityGone,
): PriorityChoice | null {
  if (!choice.ids.includes(id)) return choice;
  const ids = [...choice.ids, to ?? id].filter((one) => one !== id);
  const kept = choiceTrimmed(work, { ...choice, ids });
  const [next] = kept.ids;
  if (next === undefined) return null;
  return { ...kept, first: choice.first === id ? (to ?? next) : choice.first };
}
