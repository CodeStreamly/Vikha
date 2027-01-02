// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Which priorities go with the example a workspace started from. */
import { priorityWithout, type WorkPriorities } from '@vikha/domain';
import type { PrioritiesHeld } from './changingPriorities.ts';
import type { OwnTask } from './ownTasks.ts';

/** The lists held, and the priority of each task that is left. */
interface RanksLeft extends Pick<PrioritiesHeld, 'work'> {
  readonly tasks: readonly { readonly draft: Pick<OwnTask['draft'], 'priority'> }[];
}

/**
 * The priorities without those of these ids, which the example added and nobody changed since, but for one a new task
 * gets, one a task that is left has and one a project that is left works with.
 */
export function withoutExampleRanks({ work, tasks }: RanksLeft, example: readonly string[]): WorkPriorities {
  const used = new Set([
    ...[work.priority, ...[...work.choices.values()].flatMap(({ ids }) => ids)],
    ...tasks.map(({ draft }) => draft.priority),
  ]);
  const { priorities, priority } = work;
  return example
    .filter((id) => !used.has(id))
    .reduce<WorkPriorities>((left, id) => priorityWithout(left, id, null), { priorities, priority });
}
