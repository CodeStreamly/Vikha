// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One change of a workspace's priorities, made to what is held at that moment: the list after it, its line in the
 * history, what the tasks of a removed one take, and each refusal with its kind.
 */
import assert from 'node:assert/strict';
import { USUAL_PRIORITIES, type PriorityAsked, type WorkPriority } from '@vikha/domain';
import { test } from 'vitest';
import { prioritiesChanged, type PrioritiesHeld } from '../../src/domain/changingPriorities.ts';
import { EntryChangedError, ListChangedError } from '../../src/domain/conflict.ts';
import { PriorityStuckError } from '../../src/domain/priorityRefusals.ts';
import {
  makeChoice,
  makeLevels,
  makePrioritiesHeld,
  makePriority,
  makePriorityAdded,
  makePriorityEdited,
  makePriorityMoved,
  makePriorityRemoved,
  makeTasksOf,
  refusedAt,
} from '../priorities.ts';

/** `high` as every workspace starts with it. */
const HIGH: WorkPriority = { id: 'high', name: null, color: 'red', note: null };

/** The ids of the list after the change, the one a new task gets and the line of the history. */
function told(asked: PriorityAsked, held = makePrioritiesHeld()): unknown[] {
  const { work, summary } = prioritiesChanged(held, asked, 'new');
  return [work.priorities.map(({ id }) => id), work.priority, summary];
}

/** What the change is refused with. */
function refusal(asked: PriorityAsked, held: PrioritiesHeld = makePrioritiesHeld()): unknown {
  try {
    prioritiesChanged(held, asked, 'new');
  } catch (error: unknown) {
    return error;
  }
  return assert.fail('it was not refused');
}

test('#808 AC1: an added priority stands last under its new id, and a new task gets it when that is said', () => {
  const ids = ['high', 'normal', 'low', 'critical', 'new'];
  assert.deepEqual(
    [told(makePriorityAdded({ name: ' Later ' })), told(makePriorityAdded({ first: true }))],
    [
      [ids, 'normal', 'Added the priority «Later»'],
      [ids, 'new', 'Added the priority «Later»: a new task gets it now'],
    ],
  );
});

test.each([
  ['a name', makePriorityEdited(HIGH, { name: ' Urgent ' }), 'Renamed the priority «high» to «Urgent»'],
  ['a colour', makePriorityEdited(HIGH, { color: 'blue' }), 'Changed the priority «high»: it is «blue» now'],
  [
    'when to choose it',
    makePriorityEdited(makePriority(), { note: 'Never' }),
    'Changed the priority «Critical»: when to choose it is said anew',
  ],
  [
    'all of it',
    makePriorityEdited(makePriority(), { name: 'Now', color: 'amber', note: null, first: true }),
    'Renamed the priority «Critical» to «Now»: it is «amber» now, when to choose it is said anew, a new task gets it now',
  ],
])('#808 AC1: a priority is given %s, and the history says what changed', (_, asked, line) => {
  assert.equal(told(asked)[2], line);
});

test('#808 AC1: a priority saved as it is held changes nothing and leaves no line', () => {
  const same = [
    makePriorityEdited(HIGH, {}),
    makePriorityEdited({ id: 'normal', name: null, color: 'grey', note: null }, { first: true }),
    makePriorityMoved(['high', 'normal', 'low', 'critical']),
  ];
  const { work } = makePrioritiesHeld();
  assert.deepEqual(
    same.map((asked) => prioritiesChanged(makePrioritiesHeld(), asked, 'new')).map((one) => [one.work, one.summary]),
    same.map(() => [work, null]),
  );
});

test('#808 AC1: the priorities are put in another order', () => {
  assert.deepEqual(told(makePriorityMoved(['critical', 'high', 'normal', 'low'])), [
    ['critical', 'high', 'normal', 'low'],
    'normal',
    'Put the priorities in this order: «Critical», «high», «normal», «low»',
  ]);
});

test('#808 AC1: an order of more than ten is told by its first ten and how many more there are', () => {
  const lineOf = (count: number): unknown => {
    const held = makePrioritiesHeld([], makeLevels(count));
    const seen = held.work.priorities.map(({ id }) => id);
    return told(makePriorityMoved(['level-2'], { seen }), held)[2];
  };
  const ten =
    '«Level 2», «Level 1», «Level 3», «Level 4», «Level 5», «Level 6», «Level 7», «Level 8», «Level 9», «Level 10»';
  assert.deepEqual(
    [lineOf(10), lineOf(11), lineOf(60)],
    [
      `Put the priorities in this order: ${ten}`,
      `Put the priorities in this order: ${ten} and 1 more`,
      `Put the priorities in this order: ${ten} and 50 more`,
    ],
  );
});

test('#808 AC4: a removed priority leaves the list, and every task that had it takes the one named', () => {
  const tasks = makeTasksOf('critical', 'normal', 'critical');
  const { work, gets, summary } = prioritiesChanged(makePrioritiesHeld(tasks), makePriorityRemoved({ n: 2 }), 'new');
  assert.deepEqual(
    [{ priorities: work.priorities, priority: work.priority }, tasks.map(gets)],
    [USUAL_PRIORITIES, ['high', null, 'high']],
  );
  assert.equal(summary, 'Removed the priority «Critical»; its tasks go to «high»');
});

test('#808 AC4: where a removed priority was chosen the one named stands in its place, and others stay as they were', () => {
  const choices = new Map([
    ['harbor', makeChoice({ ids: ['critical', 'low'], first: 'critical', notes: { critical: 'A client waits' } })],
    ['pier', makeChoice()],
    ['quay', makeChoice({ ids: ['critical'], first: 'critical' })],
  ]);
  const { work } = prioritiesChanged(makePrioritiesHeld([], { choices }), makePriorityRemoved(), 'new');
  assert.deepEqual(
    [...work.choices],
    [
      ['harbor', makeChoice({ first: 'high' })],
      ['pier', makeChoice()],
      ['quay', makeChoice({ ids: ['high'], first: 'high' })],
    ],
  );
});

test('#808 AC4: a project left with nothing of its choice works with all of them again', () => {
  const choices = new Map([['quay', makeChoice({ ids: ['critical'], first: 'critical' })]]);
  const asked = makePriorityRemoved({ to: null });
  const { work, summary } = prioritiesChanged(makePrioritiesHeld([], { choices }), asked, 'new');
  assert.deepEqual([[...work.choices], summary], [[], 'Removed the priority «Critical»']);
});

test('#808 AC4: a task whose project does not work with the one named takes the nearest it works with', () => {
  const choices = new Map([['harbor', makeChoice()]]);
  const tasks = makeTasksOf('critical');
  const asked = makePriorityRemoved({ to: 'normal', n: 1 });
  const { gets } = prioritiesChanged(makePrioritiesHeld(tasks, { choices }), asked, 'new');
  assert.deepEqual(tasks.map(gets), ['low']);
});

test('#808 AC4: when the one a new task gets is removed, the one named is given from then on', () => {
  const normal: WorkPriority = { id: 'normal', name: null, color: 'grey', note: null };
  assert.equal(told(makePriorityRemoved({ was: normal, to: 'critical' }))[1], 'critical');
});

test.each([
  ['no name', makePriorityAdded({ name: ' ' }), 'name', 'empty'],
  ['the name of another', makePriorityAdded({ name: 'CRITICAL' }), 'name', 'taken'],
  ['a name too long', makePriorityEdited(HIGH, { name: 'a'.repeat(41) }), 'name', 'long'],
  ['a note too long', makePriorityEdited(HIGH, { note: 'a'.repeat(201) }), 'note', 'long'],
])('#808 AC5: a priority with %s is refused by its field and kind', (_, asked, field, kind) => {
  assert.deepEqual(refusedAt(refusal(asked)), [field, kind]);
});

test('#808 AC5: the last priority is not taken away', () => {
  const held = makePrioritiesHeld([], { priorities: [makePriority()], priority: 'critical' });
  const error = refusal(makePriorityRemoved(), held);
  assert.ok(error instanceof PriorityStuckError);
  assert.deepEqual([error.kind, error.tasks], ['last', null]);
});

test('#808 AC5: one that tasks have is not removed while nobody said where they go, and how many is told', () => {
  const error = refusal(makePriorityRemoved({ to: null }), makePrioritiesHeld(makeTasksOf('critical', 'low')));
  assert.ok(error instanceof PriorityStuckError);
  assert.deepEqual([error.kind, error.tasks], ['used', 1]);
});

test.each([
  ['another number of tasks than was told', makePriorityRemoved({ n: 1 })],
  ['a place to go that is no more', makePriorityRemoved({ to: 'gone', n: 2 })],
  ['itself to go to', makePriorityRemoved({ to: 'critical', n: 2 })],
  ['an order read before another change', makePriorityMoved(['low', 'high'], { seen: ['high', 'normal', 'low'] })],
  ['a place for one that is no more', makePriorityMoved(['gone', 'high', 'normal', 'low'])],
])('#808 AC5: a change with %s is refused as made on what is no more', (_, asked) => {
  const error = refusal(asked, makePrioritiesHeld(makeTasksOf('critical', 'critical')));
  assert.ok(error instanceof ListChangedError);
  assert.equal(error.kind, 'changed');
});

test('#808 AC5: a place to go that is no more is refused where no task has the one removed, since projects would get it', () => {
  const choices = new Map([['harbor', makeChoice({ ids: ['critical', 'low'] })]]);
  const held = makePrioritiesHeld(makeTasksOf('low'), { choices });
  assert.throws(() => prioritiesChanged(held, makePriorityRemoved({ to: 'gone' }), 'new'), ListChangedError);
});

test('#808 AC5: an entry changed or removed since it was opened is refused with what it is now', () => {
  const opened = makePriority({ name: 'Blocker' });
  const errors = [
    refusal(makePriorityEdited(opened, { color: 'blue' })),
    refusal(makePriorityRemoved({ was: opened })),
    refusal(makePriorityRemoved({ was: makePriority({ id: 'gone' }) })),
  ];
  assert.deepEqual(errors, [
    new EntryChangedError(makePriority()),
    new EntryChangedError(makePriority()),
    new EntryChangedError(null),
  ]);
});
