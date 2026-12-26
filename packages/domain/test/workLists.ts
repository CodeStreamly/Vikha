// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types of the tests of every package: a status and a type of a workspace's own, and the lists of one
 * that kept none of the starting statuses and has one type of its own among the tasks.
 *
 * @remarks
 * Reached through `@vikha/domain/testing`; the defaults are pinned by `test/workLists.test.ts`.
 */
import assert from 'node:assert/strict';
import type { WorkLists, WorkStatus, WorkType } from '../src/work.ts';

/** The status «Testing» of the workspace's own, in review. */
export function makeWorkStatus(over: Partial<WorkStatus> = {}): WorkStatus {
  return { id: 'own-status', name: 'Testing', means: 'review', ...over };
}

/** The type «Research» of the workspace's own, a task, through every status. */
export function makeWorkType(over: Partial<WorkType> = {}): WorkType {
  return { id: 'own-type', name: 'Research', level: 'task', statuses: null, ...over };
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
