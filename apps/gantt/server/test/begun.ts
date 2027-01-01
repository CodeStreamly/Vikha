// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of when work began: what a source knows of it, and a task as its source gives it.
 *
 * @remarks
 * The defaults are pinned by `test/unit/workBegan.test.ts`.
 */
import type { Beginning, SourcedTask } from '../src/domain/tasks.ts';
import { makeMilestone } from './planning.ts';

/** Made to be done on 1 Nov 2026, never moved, with nothing a person said of its days. */
export function makeBeginning(over: Partial<Beginning> = {}): Beginning {
  return { made: '2026-11-01', madeAs: 'todo', moves: [], said: null, ...over };
}

/** Task X-1 of the project Lumen as its source gives it: made to be done, with no hours logged. */
export function makeSourced(item: Partial<SourcedTask['item']> = {}, over: Partial<SourcedTask> = {}): SourcedTask {
  return {
    item: makeMilestone({ key: 'X-1', type: 'task', project: null, ...item }),
    ...{ project: 'Lumen', people: [], logged: [], beginning: makeBeginning() },
    ...over,
  };
}
