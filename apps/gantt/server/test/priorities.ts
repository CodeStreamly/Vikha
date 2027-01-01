// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of a workspace's priorities: the lists as held with «Critical» at the end, each act as the page sends it, and
 * a project's choice given; and the field and the kind a priority is refused by.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/priorityFactories.test.ts`.
 */
import assert from 'node:assert/strict';
import {
  USUAL_PRIORITIES,
  type PriorityAdding,
  type PriorityChoice,
  type PriorityDraft,
  type PriorityEditing,
  type PriorityGiving,
  type PriorityMoving,
  type PriorityRemoving,
  type WorkPriorities,
  type WorkPriority,
} from '@vikha/domain';
import type { PrioritiesHeld } from '../src/domain/changingPriorities.ts';
import { USUAL_KEPT, type KeptWork } from '../src/domain/keptWork.ts';
import type { OwnTask } from '../src/domain/ownTasks.ts';
import { PriorityRefusedError } from '../src/domain/priorityRefusals.ts';
import { makeOwnTask } from './ownTasks.ts';

/** «Critical», red, for what stops the sale. */
export const makePriority = (over: Partial<WorkPriority> = {}): WorkPriority => ({
  ...{ id: 'critical', name: 'Critical' },
  ...{ color: 'red', note: 'The shop cannot sell' },
  ...over,
});

/** The three starting priorities, then «Critical»; a new task gets `normal`. */
export const makeRanked = (): WorkPriorities => ({
  priorities: [...USUAL_PRIORITIES.priorities, makePriority()],
  priority: USUAL_PRIORITIES.priority,
});

/** So many priorities called «Level 1» and on, a new task getting the first. */
export function makeLevels(count: number): WorkPriorities {
  const entries = Array.from({ length: count }, (_, at) => String(at + 1));
  return {
    priorities: entries.map((n) => makePriority({ id: `level-${n}`, name: `Level ${n}` })),
    priority: 'level-1',
  };
}

/** What a project works with: `high` and `low`, the second for its new tasks, in no words of its own. */
export const makeChoice = (over: Partial<PriorityChoice> = {}): PriorityChoice => ({
  ...{ ids: ['high', 'low'], first: 'low', notes: {} },
  ...over,
});

/** The usual lists with «Critical» after the three starting priorities, and no project that chose. */
export function makeKept(over: Partial<KeptWork> = {}): KeptWork {
  return { ...USUAL_KEPT, ...makeRanked(), ...over };
}

/** A task of «Harbor» of each of these priorities, numbered from one. */
export function makeTasksOf(...priorities: readonly string[]): OwnTask[] {
  return priorities.map((priority, at) => makeOwnTask(`ACME-${String(at + 1)}`, { priority }));
}

/** What a person says of «Later»: blue, with no words of when to choose it. */
export function makePriorityDraft(over: Partial<PriorityDraft> = {}): PriorityDraft {
  return { name: 'Later', color: 'blue', note: null, ...over };
}

/** «Later» added, or a priority with these fields. */
export function makePriorityAdded(over: Partial<PriorityDraft> = {}): PriorityAdding {
  return { action: 'priority.add', entry: makePriorityDraft(over) };
}

/** The priority, as it was read, given these fields. */
export function makePriorityEdited(was: WorkPriority, over: Partial<PriorityDraft>): PriorityEditing {
  const { name, color, note } = was;
  return { action: 'priority.edit', was, entry: { name, color, note, ...over } };
}

/** The priorities put in this order, read in the order `makeKept` has them. */
export function makePriorityMoved(order: readonly string[], over: Partial<PriorityMoving> = {}): PriorityMoving {
  return { action: 'priority.move', order, seen: ['high', 'normal', 'low', 'critical'], ...over };
}

/** «Critical» removed, its tasks taking `high`, none of them told. */
export function makePriorityRemoved(over: Partial<PriorityRemoving> = {}): PriorityRemoving {
  return { action: 'priority.remove', was: makePriority(), to: 'high', n: 0, ...over };
}

/** A project that worked with all of them given these, with where the tasks of the rest go. */
export function makePriorityGiven(over: Partial<PriorityGiving> = {}): PriorityGiving {
  return { action: 'priority.give', seen: null, priorities: null, moves: [], ...over };
}

/** What a change is made to: the lists, the tasks of these priorities, and «Harbor» kept in Vikha. */
export function makePrioritiesHeld(tasks: readonly OwnTask[] = [], over: Partial<KeptWork> = {}): PrioritiesHeld {
  return { tasks, work: makeKept(over), projects: new Set(['harbor']) };
}

/** The field and the kind a priority or a choice is refused by; fails on any other error. */
export function refusedAt(error: unknown): readonly [field: string, kind: string] {
  assert.ok(error instanceof PriorityRefusedError);
  return [error.field, error.kind];
}
