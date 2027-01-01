// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which of the workspace's priorities a project works with, given to it: the choice after it, its line in the history,
 * what the tasks of those left out take, and each refusal with its kind.
 */
import assert from 'node:assert/strict';
import type { PriorityGiving } from '@vikha/domain';
import { test } from 'vitest';
import { ListChangedError } from '../../src/domain/conflict.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import { makeOwnTask } from '../ownTasks.ts';
import {
  makeChoice,
  makeLevels,
  makePrioritiesHeld,
  makePriorityGiven,
  makeTasksOf,
  refusedAt,
} from '../priorities.ts';

/** Where the tasks of the two priorities `makeChoice` leaves out go. */
const MOVES: PriorityGiving['moves'] = [
  { from: 'normal', to: 'low', n: 0 },
  { from: 'critical', to: 'high', n: 0 },
];

/** «Harbor», every task of which is seen but this one. */
const harbor = (hidden = ''): Parameters<typeof choiceGiven>[2] => ({
  ...{ id: 'harbor', name: 'Harbor' },
  isSeen: ({ key }) => key !== hidden,
});

/** What the giving is refused with. */
function refusal(over: Partial<PriorityGiving>, held = makePrioritiesHeld()): unknown {
  try {
    choiceGiven(held, makePriorityGiven({ priorities: makeChoice(), moves: MOVES, ...over }), harbor());
  } catch (error: unknown) {
    return error;
  }
  return assert.fail('it was not refused');
}

test('#808 AC2: a project is given its own choice, and the others keep theirs', () => {
  const choices = new Map([['pier', makeChoice({ ids: ['high'], first: 'high' })]]);
  const asked = makePriorityGiven({ priorities: makeChoice({ ids: ['low', 'high'] }), moves: MOVES });
  const { work, summary } = choiceGiven(makePrioritiesHeld([], { choices }), asked, harbor());
  assert.deepEqual([...work.choices], [...choices, ['harbor', makeChoice()]]);
  assert.equal(summary, 'The project «Harbor» works with the priorities «high», «low» now; a new task gets «low»');
});

test('#808 AC2: a choice of more than ten is told by its first ten and how many more there are', () => {
  const levels = makeLevels(60);
  const ids = levels.priorities.map(({ id }) => id);
  const asked = makePriorityGiven({ priorities: makeChoice({ ids, first: 'level-60' }) });
  const ten =
    '«Level 1», «Level 2», «Level 3», «Level 4», «Level 5», «Level 6», «Level 7», «Level 8», «Level 9», «Level 10»';
  assert.equal(
    choiceGiven(makePrioritiesHeld([], levels), asked, harbor()).summary,
    `The project «Harbor» works with the priorities ${ten} and 50 more now; a new task gets «Level 60»`,
  );
});

test('#808 AC4: the tasks of a priority left out take the one named, those of other projects and of the rest stay', () => {
  const others = [makeOwnTask('ACME-8', { kind: 'epic', priority: null }), makeOwnTask('ACME-9', { project: 'pier' })];
  const tasks = [...makeTasksOf('normal', 'critical', 'high'), ...others];
  const moves = MOVES.map((move) => ({ ...move, n: 1 }));
  const asked = makePriorityGiven({ priorities: makeChoice(), moves });
  assert.deepEqual(tasks.map(choiceGiven(makePrioritiesHeld(tasks), asked, harbor()).gets), [
    'low',
    'high',
    ...[null, null, null],
  ]);
});

test('#808 AC4: a task the person does not see is not in the number told, and takes the same', () => {
  const tasks = makeTasksOf('normal', 'normal');
  const [normal, critical] = MOVES;
  assert.ok(normal !== undefined && critical !== undefined);
  const asked = makePriorityGiven({ priorities: makeChoice(), moves: [{ ...normal, n: 1 }, critical] });
  assert.deepEqual(tasks.map(choiceGiven(makePrioritiesHeld(tasks), asked, harbor('ACME-2')).gets), ['low', 'low']);
});

test('#808 AC2: a project works with all of them again, and what it chose already leaves no line', () => {
  const held = makePrioritiesHeld([], { choices: new Map([['harbor', makeChoice()]]) });
  const [all, same] = [
    choiceGiven(held, makePriorityGiven({ seen: makeChoice() }), harbor()),
    choiceGiven(held, makePriorityGiven({ seen: makeChoice(), priorities: makeChoice(), moves: MOVES }), harbor()),
  ];
  assert.deepEqual(
    [[...all.work.choices], all.summary, [...same.work.choices], same.summary],
    [[], 'The project «Harbor» works with every priority again', [['harbor', makeChoice()]], null],
  );
});

test.each<readonly [string, Partial<PriorityGiving>, string, string]>([
  ['of nothing', { priorities: makeChoice({ ids: [] }) }, 'ids', 'none'],
  ['with a note too long', { priorities: makeChoice({ notes: { low: 'a'.repeat(201) } }) }, 'note', 'long'],
])('#808 AC5: a choice %s is refused by its field and kind', (_, over, field, kind) => {
  assert.deepEqual(refusedAt(refusal(over)), [field, kind]);
});

test.each<readonly [string, Partial<PriorityGiving>]>([
  ['a choice that is not the one kept', { seen: makeChoice() }],
  ['a priority that is no more', { priorities: makeChoice({ ids: ['high', 'low', 'gone'] }) }],
  ['no word of where one left out goes', { moves: MOVES.slice(1) }],
  ['a place to go the project does not work with', { moves: MOVES.map((move) => ({ ...move, to: 'normal' })) }],
  ['another number of tasks than was told', { moves: MOVES.map((move) => ({ ...move, n: 2 })) }],
])('#808 AC5: a choice sent with %s is refused as made on what is no more', (_, over) => {
  assert.ok(refusal(over, makePrioritiesHeld(makeTasksOf('normal'))) instanceof ListChangedError);
});
