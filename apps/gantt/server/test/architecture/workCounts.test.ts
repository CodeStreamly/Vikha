// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How many tasks each status and type of a workspace has is what the design system's settings show (`GanttWork.used`),
 * for any tasks a tracker gives and any lists work can go on with.
 *
 * @remarks
 * Every list drawn can start and finish work and keeps a type on each level, as the rules hold them; the rest is random.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import { WORK_LEVELS, WORK_MEANINGS, workInOrder, type WorkLists } from '@vikha/domain';
import { workCounted } from '../../src/domain/workCounts.ts';
import { designed } from '../design.ts';
import { makeMilestone } from '../planning.ts';
import { makeWorkStatus, makeWorkType } from '../work.ts';

/** The meanings of statuses work can start and finish in, some others among them. */
const meanings = fc
  .tuple(fc.constantFrom('backlog', 'todo'), fc.array(fc.constantFrom(...WORK_MEANINGS), { maxLength: 6 }))
  .map(([start, more]) => [...more, start, 'done'] as const);

/** The ids of the types: the tracker's own words, whatever level each stands on, among others. */
const typeIds = fc.shuffledSubarray(['epic', 'story', 'task', 'bug', 'subtask', 't-1', 't-2', 't-3'], { minLength: 3 });

/** Lists work can go on with: each level has a type. */
const lists: fc.Arbitrary<WorkLists> = fc.record({ means: meanings, ids: typeIds }).map(({ means, ids }) =>
  workInOrder({
    statuses: means.map((one, at) => makeWorkStatus({ id: `s-${String(at)}`, means: one })),
    types: ids.map((id, at) => makeWorkType({ id, level: WORK_LEVELS[at % 3] ?? 'task' })),
  }),
);

/** Tasks of every type and status, some of them work that never ends or an invoice. */
const items = fc.array(
  fc
    .record({
      type: fc.constantFrom('epic', 'story', 'task', 'bug', 'subtask'),
      status: fc.constantFrom('To Do', 'In Progress', 'In Review', 'Blocked', 'Done', 'Canceled'),
      loe: fc.boolean(),
      invoice: fc.boolean(),
    })
    .map((drawn) => makeMilestone(drawn)),
  { maxLength: 12 },
);

/** How many tasks the design system finds in each entry of the lists. */
const USED = `return ['statuses', 'types'].map((list) =>
  input.work[list].map(({ id }) => NS.GanttWork.used(input, list, id).length));`;

test.prop([lists, items])('each status and type has as many tasks as the settings’ page shows', (work, tasks) => {
  const { statuses, types } = workCounted(work, tasks);
  const keyed = tasks.map((task, at) => ({ ...task, key: `K-${String(at)}` }));
  assert.deepEqual(
    [statuses.map((one) => one.tasks), types.map((one) => one.tasks)],
    designed(USED, { work, items: keyed, projects: [], people: [] }),
  );
});
