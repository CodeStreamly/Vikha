// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rules `@vikha/domain` keeps a workspace's statuses and types by are the design system's (`GanttWork`), for any
 * lists: the usual ones, their order, what is wrong with an entry, what cannot be removed, where a removed one's tasks
 * may go, and the lists after a change.
 *
 * @remarks
 * The lists are drawn at random, some starting entries among them and some not. The design system answers
 * with its interface's words; each stands for one kind here.
 */
import assert from 'node:assert/strict';
import { fc, test } from '@fast-check/vitest';
import {
  meaningStuck,
  removalStuck,
  removalTargets,
  USUAL_WORK,
  WORK_LEVELS,
  WORK_MEANINGS,
  workInOrder,
  workProblem,
  workWith,
  workWithout,
  type WorkEntry,
  type WorkLists,
} from '@vikha/domain';
import { crossed, designed } from '../design.ts';

/** What the design system calls each kind of problem. */
const WORDS = { empty: 'work.err.name', taken: 'work.err.taken', ends: 'work.err.ends' } as const;

/** What it calls each reason a status cannot change what it means. */
const HELD = { last: 'work.err.last', type: 'work.err.lastType' } as const;

/** A name as it is kept: one word in other letters among them, some none. */
const kept = fc.constantFrom(null, 'Testing', 'testing', 'Launch', 'LAUNCH', 'Ideas');

/** A name as it is typed: with spaces around it, or nothing but them. */
const typed = fc.constantFrom(null, '', ' ', ' testing ', 'Launch', 'Planning');

/** The ids of statuses: four of those a workspace starts with, and four of its own. */
const STATUS_IDS = ['todo', 'progress', 'done', 'canceled', 's-1', 's-2', 's-3', 's-4'];

/** The ids of types: three of those a workspace starts with, and three of its own. */
const TYPE_IDS = ['epic', 'bug', 'subtask', 't-1', 't-2', 't-3'];

/** A status, of any meaning. */
const status = fc.record({
  id: fc.constantFrom(...STATUS_IDS),
  name: kept,
  means: fc.constantFrom(...WORK_MEANINGS),
});

/** A type, of any level, through every status or some. */
const type = fc.record({
  id: fc.constantFrom(...TYPE_IDS),
  name: kept,
  level: fc.constantFrom(...WORK_LEVELS),
  statuses: fc.option(fc.subarray(STATUS_IDS), { nil: null }),
});

/** Lists in any order, no two entries of one with the same id. */
const anyOrder: fc.Arbitrary<WorkLists> = fc.record({
  statuses: fc.uniqueArray(status, { selector: ({ id }) => id, minLength: 1 }),
  types: fc.uniqueArray(type, { selector: ({ id }) => id, minLength: 1 }),
});

/** A workspace's lists as they are read. */
const work = anyOrder.map(workInOrder);

/** A status or a type to be kept. */
const draft: fc.Arbitrary<WorkEntry> = fc.oneof(
  fc.tuple(status, typed).map(([entry, name]) => ({ list: 'statuses' as const, entry: { ...entry, name } })),
  fc.tuple(type, typed).map(([entry, name]) => ({ list: 'types' as const, entry: { ...entry, name } })),
);

/** The entry of the lists at a place drawn at random. */
function entryAt({ statuses, types }: WorkLists, [isType, place]: readonly [boolean, number]): WorkEntry[] {
  const [oneStatus, oneType] = [statuses[place % statuses.length], types[place % types.length]];
  if (isType) return oneType === undefined ? [] : [{ list: 'types', entry: oneType }];
  return oneStatus === undefined ? [] : [{ list: 'statuses', entry: oneStatus }];
}

/** A place in either list. */
const place = fc.tuple(fc.boolean(), fc.nat({ max: 7 }));

test('the usual statuses and types are the design system’s', () => {
  const usual = designed('return { statuses: NS.GanttWork.STATUSES, types: NS.GanttWork.TYPES };', null);
  assert.deepEqual(crossed(USUAL_WORK), usual);
});

test.prop([anyOrder])('the lists are shown in the design system’s order', (lists) => {
  const script = 'const { statuses, types } = NS.GanttWork.of({ work: input }); return { statuses, types };';
  assert.deepEqual(crossed(workInOrder(lists)), designed(script, lists));
});

test.prop([work, draft])('what is wrong with an entry is what the design system finds', (lists, about) => {
  const theirs = designed('return NS.GanttWork.problem(input.lists, input.about.list, input.about.entry);', {
    lists,
    about,
  });
  const { name: called, statuses } = workProblem(lists, about);
  const held = about.list === 'statuses' ? meaningStuck(lists, about.entry) : null;
  const ours = {
    name: called && WORDS[called],
    means: held === null ? undefined : HELD[held.why],
    statuses: statuses && WORDS[statuses],
  };
  assert.deepEqual(crossed(ours), theirs);
});

/** What is asked about one entry: what we answer, and the design system's script, a function of the entry too. */
const OF_ENTRY: readonly (readonly [string, (lists: WorkLists, one: WorkEntry) => unknown, string])[] = [
  [
    'why an entry cannot be removed is what the design system finds',
    removalStuck,
    `({ list, entry }) => {
      const kept = NS.GanttWork.keep(input.lists, list, entry.id);
      return kept && (kept.type === null ? { why: kept.why } : kept);
    }`,
  ],
  [
    'a removed entry’s tasks may go where the design system lets them',
    (lists, one) => removalTargets(lists, one).toSorted(),
    `({ list, entry }) =>
      NS.GanttWork.targets({ work: input.lists }, list, entry.id).map(({ id }) => id).sort()`,
  ],
  [
    'the lists after an entry is removed are the design system’s',
    workWithout,
    `({ list, entry }) => {
      const { work } = NS.GanttWork.remove({ work: input.lists, items: [] }, list, entry.id, null);
      return { statuses: work.statuses, types: work.types };
    }`,
  ],
];

for (const [name, ours, script] of OF_ENTRY) {
  test.prop([work, place])(name, (lists, at) => {
    const about = entryAt(lists, at);
    const theirs = designed(`return input.about.map(${script});`, { lists, about });
    assert.deepEqual(crossed(about.map((one) => ours(lists, one))), theirs);
  });
}

test.prop([work, draft])('the lists after an entry is kept are the design system’s', (lists, about) => {
  const script = `const { work } = NS.GanttWork.save({ work: input.lists, items: [] }, input.about.list, input.about.entry);
    return { statuses: work.statuses, types: work.types };`;
  assert.deepEqual(crossed(workWith(lists, about)), designed(script, { lists, about }));
});
