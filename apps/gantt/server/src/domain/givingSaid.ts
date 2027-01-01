// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which priorities a project is to work with said in words, as an agent says it: each by its id or its name, what is left
 * out staying as it is, and how many tasks the choice leaves counted here, never told by the agent.
 *
 * @remarks
 * Whatever is said and would be kept nowhere is refused with the way that works, so an agent never tells its person of a
 * change that was not made. The rules of what may be done are `givingPriorities.ts`'s.
 */
import {
  fitPriority,
  prioritiesThere,
  type PriorityChoice,
  type WorkPriorities,
  type WorkPriority,
} from '@vikha/domain';
import { answersSaid, type AnswersSaid } from './answersSaid.ts';
import type { PrioritiesHeld } from './changingPriorities.ts';
import { called, listed, meant } from './entriesSaid.ts';
import { seenWith, type GivenTo, type Giving, type Move } from './givingPriorities.ts';
import { RefusedError } from './recording.ts';

/** What a refusal calls a priority, and one of those the project is to work with. */
const [NOUN, OF_THESE] = ['priority', 'priority of these'];

/** What the tasks of one priority left out get, all of them or each its own. */
interface MoveSaid extends AnswersSaid {
  readonly from: string;
  readonly to: string;
}

/** Which priorities a project is to work with, in words. */
export interface GivingSaid {
  /** Null for all of them. */
  readonly priorities: readonly string[] | null;
  /** The one a new task gets; left out, the one it gave, or the workspace's usual one, where it is among them. */
  readonly first?: string | undefined;
  /** When to choose some of them in this project; a null note takes its own words away. */
  readonly notes?: readonly { readonly priority: string; readonly note: string | null }[] | undefined;
  /** What the tasks of each one left out get. */
  readonly moves?: readonly MoveSaid[] | undefined;
}

/** Refuses a priority said twice in one field, since only one of the two could be kept. */
function refuseTwice({ priorities }: WorkPriorities, words: readonly string[], field: 'moves' | 'notes'): void {
  const ones = words.map((one) => meant(priorities, one, NOUN));
  const twice = ones.find((one, at) => ones.indexOf(one) !== at);
  if (twice !== undefined) throw new RefusedError(`«${called(twice)}» is said twice in "${field}": say it once`);
}

/** The priorities a project is to work with, and what it chose before. */
interface Chosen {
  readonly chosen: readonly WorkPriority[];
  readonly before: PriorityChoice | undefined;
}

/**
 * The project's words for when to choose each: those it had, with what is said of them now.
 *
 * @throws RefusedError for words on one it is not to work with, and for two on one.
 */
function notesSaid(
  work: WorkPriorities,
  { chosen, before }: Chosen,
  said: GivingSaid['notes'] = [],
): Record<string, string> {
  const words = said.map(({ priority }) => priority);
  refuseTwice(work, words, 'notes');
  const notes = new Map(Object.entries(before?.notes ?? {}));
  for (const { priority, note } of said) {
    const one = note === null ? meant(work.priorities, priority, NOUN) : meant(chosen, priority, OF_THESE);
    notes.set(one.id, note ?? '');
  }
  return Object.fromEntries([...notes].filter(([, note]) => note !== ''));
}

/** The priorities said for a project, and what it chose before. */
interface Choosing {
  readonly named: readonly string[];
  readonly before: PriorityChoice | undefined;
}

/** The choice said, in the workspace's order. */
function choiceSaid(work: WorkPriorities, { named, before }: Choosing, said: GivingSaid): PriorityChoice {
  const ones = named.map((one) => meant(work.priorities, one, NOUN));
  const chosen = work.priorities.filter((one) => ones.includes(one));
  const ids = chosen.map(({ id }) => id);
  const usual = prioritiesThere(work, { ids, first: before?.first ?? work.priority, notes: {} }).priority;
  const first = said.first === undefined ? usual : meant(chosen, said.first, OF_THESE).id;
  return { ids, first, notes: notesSaid(work, { chosen, before }, said.notes) };
}

/**
 * What is said of the tasks of each priority left out, by its id.
 *
 * @throws RefusedError for a move of one the project goes on working with, whose tasks keep it, and for two of one.
 */
function movesTold(
  work: WorkPriorities,
  { ids }: PriorityChoice,
  moves: readonly MoveSaid[],
): ReadonlyMap<string, MoveSaid> {
  const from = moves.map((one) => one.from);
  refuseTwice(work, from, 'moves');
  const told = new Map(moves.map((one) => [meant(work.priorities, one.from, NOUN).id, one]));
  const staying = work.priorities.find(({ id }) => ids.includes(id) && told.has(id));
  if (staying === undefined) return told;
  const way = 'leave it out of "priorities" to move them, or its move out of "moves"';
  throw new RefusedError(`The project goes on working with «${called(staying)}», so its tasks keep it: ${way}`);
}

/**
 * Where the tasks of each priority left out go: where it is said, else the nearest for one that no task has.
 *
 * @throws RefusedError with how many tasks each one has that waits for the person's answer; what {@link movesTold}
 *   throws.
 */
function movesSaid(held: PrioritiesHeld, choice: PriorityChoice, asked: GivingTo): Move[] {
  const [{ work }, { ids }] = [held, choice];
  const among = work.priorities.filter(({ id }) => ids.includes(id));
  const told = movesTold(work, choice, asked.said.moves ?? []);
  const left = work.priorities.filter(({ id }) => !ids.includes(id));
  const counted = left.map((one) => ({ one, to: told.get(one.id), n: seenWith(held, asked.to, one.id).length }));
  const waiting = counted.filter(({ to, n }) => to === undefined && n > 0);
  if (waiting.length > 0) {
    const what = waiting.map(({ one, n }) => `«${called(one)}» (${String(n)})`).join(', ');
    const ask = 'ask the person which priority they get and say it in "moves"';
    throw new RefusedError(`Tasks of the project have priorities it would work with no more: ${what}: ${ask}`);
  }
  const idOf = (one: string): string => meant(among, one, OF_THESE).id;
  return counted.map(({ one: { id: from }, to: said, n }) => {
    if (said === undefined) return { from, n, to: fitPriority(work, choice, from) };
    return { from, n, to: idOf(said.to), ...answersSaid(said, (one) => ({ to: idOf(one.to) })) };
  });
}

/** What is said of a project, and the project. */
interface GivingTo {
  readonly said: GivingSaid;
  readonly to: GivenTo;
}

/**
 * Refuses what goes only with naming the priorities, said with every priority again.
 *
 * @throws RefusedError with the way that works.
 */
function refuseBeside({ priorities }: WorkPriorities, { first, notes = [], moves = [] }: GivingSaid): void {
  if (first !== undefined || notes.length > 0) {
    const way = 'to say "first" or "notes", name all of them in "priorities"';
    throw new RefusedError(`null is every priority, with nothing of the project’s own: ${way}. ${listed(priorities)}`);
  }
  if (moves.length === 0) return;
  throw new RefusedError('The project works with every priority, so no task moves: leave "moves" out');
}

/**
 * What the project is given, as the page would send it over what is held now.
 *
 * @throws RefusedError when what it names is not there, or tasks of a priority left out wait for the person's answer,
 *   and for anything said that would be kept nowhere.
 */
export function givingSaid(held: PrioritiesHeld, to: GivenTo, said: GivingSaid): Giving {
  const { work } = held;
  const before = work.choices.get(to.id);
  const [action, seen] = ['priority.give' as const, before ?? null];
  const { priorities: named } = said;
  if (named === null) {
    refuseBeside(work, said);
    return { action, seen, priorities: null, moves: [] };
  }
  if (named.length === 0) return { action, seen, priorities: { ids: [], first: work.priority, notes: {} }, moves: [] };
  const priorities = choiceSaid(work, { named, before }, said);
  return { action, seen, priorities, moves: movesSaid(held, priorities, { said, to }) };
}
