// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the workspace's priorities said in words, as an agent says it: each by its id or its name, what is left out
 * staying as it is, and how many tasks a removal leaves counted here, never told by the agent.
 *
 * @remarks
 * The words are looked up in the lists held as the change is made. The rules of what may be done are
 * `changingPriorities.ts`'s; what a project is given is said in `givingSaid.ts`.
 */
import type { PriorityColor, WorkPriority } from '@vikha/domain';
import { answersSaid, type AnswersSaid } from './answersSaid.ts';
import { prioritiesChanged, type PrioritiesChanged, type PrioritiesHeld } from './changingPriorities.ts';
import { answersTo, called, listed, meant } from './entriesSaid.ts';
import { RefusedError } from './recording.ts';

/** A priority added. */
interface Adding extends Omit<WorkPriority, 'id'> {
  readonly action: 'priority.add';
  readonly name: string;
  readonly first?: true | undefined;
}

/** A priority changed, in what is said of it. */
interface Editing {
  readonly action: 'priority.edit';
  readonly priority: string;
  readonly name?: string | undefined;
  readonly color?: PriorityColor | undefined;
  readonly note?: string | null | undefined;
  readonly first?: true | undefined;
}

/** The priorities put in this order, those not named after them as they stood. */
interface Moving {
  readonly action: 'priority.move';
  readonly order: readonly string[];
}

/** A priority removed, and the one its tasks get, all of them or each its own. */
interface Removing extends AnswersSaid {
  readonly action: 'priority.remove';
  readonly priority: string;
  readonly to?: string | undefined;
}

/** One change of the workspace's priorities in words. */
export type PrioritySaid = Adding | Editing | Moving | Removing;

/** What a refusal calls a priority. */
const NOUN = 'priority';

/** What a new task gets from now on, where it is said. */
function firstSaid(isFirst: true | undefined): { readonly first?: true } {
  return isFirst === undefined ? {} : { first: isFirst };
}

/** The edit over the priority as it is held; a starting one called what it is called already stays unnamed. */
function edited(held: PrioritiesHeld, said: Editing): PrioritiesChanged {
  const was = meant(held.work.priorities, said.priority, NOUN);
  const { action, name = was.name, color = was.color, note = was.note } = said;
  const isSame = was.name === null && name !== null && answersTo(was, name);
  const entry = { name: isSame ? null : name, color, note, ...firstSaid(said.first) };
  return prioritiesChanged(held, { action, was, entry }, was.id);
}

/**
 * The priority removed.
 *
 * @throws RefusedError when tasks have it and nothing says which they get, or nothing they could get is called so.
 */
function removed(held: PrioritiesHeld, { action, priority, to, ...said }: Removing): PrioritiesChanged {
  const { priorities } = held.work;
  const was = meant(priorities, priority, NOUN);
  const n = held.tasks.filter(({ draft }) => draft.priority === was.id).length;
  const others = priorities.filter(({ id }) => id !== was.id);
  const place = `${NOUN} its tasks may get`;
  const answers = answersSaid(said, (one) => ({ to: meant(others, one.to, place).id }));
  if (others.length > 0 && to === undefined && n > 0 && answers.mark === undefined) {
    const ask = 'ask the person which priority they get and say it in "to"';
    throw new RefusedError(`The priority «${called(was)}» has tasks (${String(n)}): ${ask}. ${listed(others)}`);
  }
  const taken = others.length === 0 || to === undefined ? null : meant(others, to, place).id;
  return prioritiesChanged(held, { action, was, to: taken, n, ...answers }, was.id);
}

/**
 * The lists held with the change said made, and its line in the history; `id` the id of a priority it adds.
 *
 * @throws RefusedError when what it names is not there, or a removal leaves tasks with nobody's answer; what
 *   {@link prioritiesChanged} throws.
 */
export function prioritySaid(held: PrioritiesHeld, said: PrioritySaid, id: string): PrioritiesChanged {
  if (said.action === 'priority.edit') return edited(held, said);
  if (said.action === 'priority.remove') return removed(held, said);
  if (said.action === 'priority.add') {
    const { action, name, color, note } = said;
    return prioritiesChanged(held, { action, entry: { name, color, note, ...firstSaid(said.first) } }, id);
  }
  const { priorities } = held.work;
  const order = [...new Set(said.order.map((one) => meant(priorities, one, NOUN).id))];
  return prioritiesChanged(held, { action: said.action, order, seen: priorities.map((one) => one.id) }, id);
}
