// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses, types and priorities of the tests of every package: one of each of a workspace's own, the lists of a
 * workspace that kept none of the starting statuses and has one type of its own among the tasks, and the priorities of
 * one that put its own over the starting ones.
 *
 * @remarks
 * Reached through `@vikha/domain/testing`; the defaults are pinned by `test/workLists.test.ts`.
 */
import assert from 'node:assert/strict';
import type { PriorityChoice, WorkPriorities, WorkPriority } from '../src/priorities.ts';
import { priorityWith, USUAL_PRIORITIES } from '../src/priorityRules.ts';
import type { WorkLists, WorkStatus, WorkType } from '../src/work.ts';

/** The status «Testing» of the workspace's own, in review. */
export function makeWorkStatus(over: Partial<WorkStatus> = {}): WorkStatus {
  return { id: 'own-status', name: 'Testing', means: 'review', ...over };
}

/** The type «Research» of the workspace's own, a task, through every status. */
export function makeWorkType(over: Partial<WorkType> = {}): WorkType {
  return { id: 'own-type', name: 'Research', level: 'task', statuses: null, ...over };
}

/** The priority «Critical» of the workspace's own, red, for what stops the sale. */
export function makePriority(over: Partial<WorkPriority> = {}): WorkPriority {
  return { id: 'critical', name: 'Critical', color: 'red', note: 'The shop cannot sell', ...over };
}

/** The starting priorities with «Critical» after them, a new task's still the usual one. */
export function makeRanked(...added: readonly WorkPriority[]): WorkPriorities {
  const all = added.length === 0 ? [makePriority()] : added;
  return all.reduce((work, entry) => priorityWith(work, entry, false), USUAL_PRIORITIES);
}

/** A project's choice: `high` and `low` alone, its new tasks `low`, with no words of its own. */
export function makeChoice(over: Partial<PriorityChoice> = {}): PriorityChoice {
  return { ids: ['high', 'low'], first: 'low', notes: {}, ...over };
}

/** Lumen Works' lists: «Ideas», «In the cut» and «Aired» for statuses, «Shoot» through the first and last its only task. */
export function makeLumenWork(): WorkLists {
  return {
    statuses: [
      makeWorkStatus({ id: 'ideas', name: 'Ideas', means: 'backlog' }),
      makeWorkStatus({ id: 'cut', name: 'In the cut', means: 'progress' }),
      makeWorkStatus({ id: 'aired', name: 'Aired', means: 'done' }),
    ],
    types: [
      makeWorkType({ id: 'epic', name: null, level: 'over' }),
      makeWorkType({ id: 'shoot', name: 'Shoot', statuses: ['ideas', 'aired'] }),
      makeWorkType({ id: 'subtask', name: null, level: 'sub' }),
    ],
  };
}

/** The entry of these lists called this, or known by this id; a failure when there is none. */
export function entryCalled<L extends 'statuses' | 'types'>(
  lists: WorkLists,
  list: L,
  called: string,
): WorkLists[L][0] {
  const found = [...lists[list]].find(({ id, name }) => id === called || name === called);
  assert.ok(found !== undefined, `nothing is called «${called}»`);
  return found;
}
