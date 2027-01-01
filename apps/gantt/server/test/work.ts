// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of a workspace's statuses and types: one of its own of each, the lists of a workspace that kept none of the
 * starting statuses, each change as the page sends it, and an entry found by what it is called.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/workFactories.test.ts`.
 */
import assert from 'node:assert/strict';
import type { WorkAdding, WorkEditing, WorkLists, WorkRemoving, WorkStatus, WorkType } from '@vikha/domain';

/** What «Testing» says beside its id: a status of work in review. */
const TESTING = { name: 'Testing', means: 'review' } as const;

/** What «Research» says beside its id: a task that goes through every status. */
const RESEARCH = { name: 'Research', level: 'task', statuses: null } as const;

/** The status «Testing» of the workspace's own. */
export const makeWorkStatus = (over: Partial<WorkStatus> = {}): WorkStatus => ({
  id: 'own-status',
  ...TESTING,
  ...over,
});

/** The type «Research» of the workspace's own. */
export const makeWorkType = (over: Partial<WorkType> = {}): WorkType => ({ id: 'own-type', ...RESEARCH, ...over });

/** Lumen Works' statuses: the id, the name and what each means. */
const LUMEN_STATUSES = [
  ['ideas', 'Ideas', 'backlog'],
  ['cut', 'In the cut', 'progress'],
  ['aired', 'Aired', 'done'],
] as const;

/** Lumen Works' types: the id, the name, the level and the statuses each goes through, null for every one. */
const LUMEN_TYPES = [
  ['epic', null, 'over', null],
  ['shoot', 'Shoot', 'task', ['ideas', 'aired']],
  ['subtask', null, 'sub', null],
] as const;

/** Lumen Works' lists: none of the starting statuses, and one type of its own, «Shoot», for its tasks. */
export const makeLumenWork = (): WorkLists => ({
  statuses: LUMEN_STATUSES.map(([id, name, means]) => ({ id, name, means })),
  types: LUMEN_TYPES.map(([id, name, level, statuses]) => ({ id, name, level, statuses: statuses && [...statuses] })),
});

/** Lumen Works' lists with one more status to start in, «Pitches», and one more type of a task, «Interview». */
export function makeRoomyWork(): WorkLists {
  const { statuses, types } = makeLumenWork();
  return {
    statuses: [...statuses, makeWorkStatus({ id: 'pitches', name: 'Pitches', means: 'todo' })],
    types: [...types, makeWorkType({ id: 'interview', name: 'Interview' })].map((type) => ({
      ...type,
      statuses: null,
    })),
  };
}

/** The one of the list called this, or known by this id; a failure when there is none. */
function foundIn<Entry extends WorkStatus | WorkType>(list: readonly Entry[], called: string): Entry {
  const found = list.find(({ id, name }) => id === called || name === called);
  assert.ok(found !== undefined, `nothing is called «${called}»`);
  return found;
}

/** The status the workspace calls this or knows by this id. */
export const statusCalled = ({ statuses }: WorkLists, called: string): WorkStatus => foundIn(statuses, called);

/** The type the workspace calls this or knows by this id. */
export const typeCalled = ({ types }: WorkLists, called: string): WorkType => foundIn(types, called);

/** «Testing» added, or a status with these fields. */
export function makeStatusAdded(over: Partial<Omit<WorkStatus, 'id'>> = {}): WorkAdding {
  return { action: 'work.add', list: 'statuses', entry: { ...TESTING, ...over } };
}

/** «Research» added, or a type with these fields. */
export function makeTypeAdded(over: Partial<Omit<WorkType, 'id'>> = {}): WorkAdding {
  return { action: 'work.add', list: 'types', entry: { ...RESEARCH, ...over } };
}

/** The status, as it was read, given these fields. */
export function makeStatusEdited(was: WorkStatus, over: Partial<Omit<WorkStatus, 'id'>>): WorkEditing {
  return { action: 'work.edit', list: 'statuses', was, entry: { name: was.name, means: was.means, ...over } };
}

/** The type, as it was read, given these fields. */
export function makeTypeEdited(was: WorkType, over: Partial<Omit<WorkType, 'id' | 'level'>>): WorkEditing {
  return { action: 'work.edit', list: 'types', was, entry: { name: was.name, statuses: was.statuses, ...over } };
}

/** The status, as it was read, removed, its tasks going there. */
export function makeStatusRemoved(was: WorkStatus, to: string | null = null): WorkRemoving {
  return { action: 'work.remove', list: 'statuses', was, to };
}

/** The type, as it was read, removed, its tasks going there. */
export function makeTypeRemoved(was: WorkType, to: string | null = null): WorkRemoving {
  return { action: 'work.remove', list: 'types', was, to };
}

/** Who moves the tasks a change of the lists moves, and when. */
export const makeMoving = (): { readonly by: string; readonly at: string } => ({ by: 'pm-1', at: '2026-12-03T14:05' });
