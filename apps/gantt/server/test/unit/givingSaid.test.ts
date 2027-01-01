// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which priorities a project is to work with said in words, as an agent says it: what is left out staying as it is, tasks
 * with nobody's answer told of with how many there are, and nothing said passed over in silence.
 */
import assert from 'node:assert/strict';
import type { PriorityGiving } from '@vikha/domain';
import { test } from 'vitest';
import type { PrioritiesHeld } from '../../src/domain/changingPriorities.ts';
import { choiceGiven } from '../../src/domain/givingPriorities.ts';
import { givingSaid, type GivingSaid } from '../../src/domain/givingSaid.ts';
import { PriorityRefusedError } from '../../src/domain/priorityRefusals.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { makeChoice, makePrioritiesHeld, makeTasksOf } from '../priorities.ts';

/** «Harbor», every task of it seen. */
const HARBOR = { id: 'harbor', name: 'Harbor', isSeen: () => true };

/** What «Harbor» is given for what is said. */
const given = (said: Partial<GivingSaid>, held: PrioritiesHeld = makePrioritiesHeld()): PriorityGiving =>
  givingSaid(held, HARBOR, { priorities: ['High', 'low'], ...said });

/** The words what is said of «Harbor» is refused with. */
function refusalOf(said: Partial<GivingSaid>): string {
  try {
    given(said);
  } catch (error: unknown) {
    assert.ok(error instanceof RefusedError);
    return error.message;
  }
  return assert.fail('it was not refused');
}

/** What is there, as a refusal lists it. */
const THERE = 'There are: «High» (high), «Normal» (normal), «Low» (low), «Critical» (critical)';

test('#808 AC6: a project is given what is said, a new task getting the workspace’s usual one where it is among them', () => {
  const held = makePrioritiesHeld(makeTasksOf('low'));
  const [some, usual] = [given({}, held), given({ priorities: ['normal', 'low'] }, held)];
  assert.deepEqual(some, {
    ...{ action: 'priority.give', seen: null, priorities: makeChoice({ first: 'high' }) },
    moves: [
      { from: 'normal', to: 'low', n: 0 },
      { from: 'critical', to: 'low', n: 0 },
    ],
  });
  assert.equal(usual.priorities?.first, 'normal');
});

test('#808 AC6: a project keeps the first and the words it had where nothing else is said of them', () => {
  const seen = makeChoice({ notes: { high: 'A client waits', low: 'Any day' } });
  const held = makePrioritiesHeld([], { choices: new Map([['harbor', seen]]) });
  const notes = [
    { priority: 'high', note: null },
    { priority: 'normal', note: 'This week' },
  ];
  const { priorities } = given({ priorities: ['high', 'normal', 'low'], notes }, held);
  assert.deepEqual(priorities, {
    ids: ['high', 'normal', 'low'],
    first: 'low',
    notes: { low: 'Any day', normal: 'This week' },
  });
  assert.deepEqual(given({ first: 'High' }, held).priorities?.first, 'high');
});

test('#808 AC6: a project given fewer waits for what its tasks get, told how many have each left out', () => {
  const held = makePrioritiesHeld(makeTasksOf('normal', 'critical', 'normal', 'low'));
  const ask = 'ask the person which priority they get and say it in "moves"';
  const waiting = (what: string): RefusedError =>
    new RefusedError(`Tasks of the project have priorities it would work with no more: ${what}: ${ask}`);
  assert.throws(() => given({}, held), waiting('«Normal» (2), «Critical» (1)'));
  assert.throws(() => given({ moves: [{ from: 'critical', to: 'high' }] }, held), waiting('«Normal» (2)'));
  const moves = [
    { from: 'critical', to: 'high' },
    { from: 'Normal', to: 'Low' },
  ];
  assert.deepEqual(given({ moves }, held).moves, [
    { from: 'normal', to: 'low', n: 2 },
    { from: 'critical', to: 'high', n: 1 },
  ]);
});

test('#808 AC6: a project given none is asked of no task, and is refused for having none', () => {
  const held = makePrioritiesHeld(makeTasksOf('low'));
  const asked = given({ priorities: [] }, held);
  assert.deepEqual([asked.priorities?.ids, asked.moves], [[], []]);
  assert.throws(() => choiceGiven(held, asked, HARBOR), new PriorityRefusedError('ids', 'none'));
});

test('#808 AC6: a project is given all of them again', () => {
  assert.deepEqual(given({ priorities: null }), { action: 'priority.give', seen: null, priorities: null, moves: [] });
});

test('#808 AC6: every priority again takes nothing of the project’s own, and says how it is given', () => {
  const ways = [{ first: 'High' }, { notes: [{ priority: 'High', note: 'A client waits' }] }];
  const naming = `null is every priority, with nothing of the project’s own: to say "first" or "notes", name all of them in "priorities". ${THERE}`;
  assert.deepEqual(
    ways.map((said) => refusalOf({ priorities: null, ...said })),
    [naming, naming],
  );
  const moves = [{ from: 'Normal', to: 'Low' }];
  const staying = 'The project works with every priority, so no task moves: leave "moves" out';
  assert.equal(refusalOf({ priorities: null, moves }), staying);
  assert.equal(given({ priorities: null, notes: [], moves: [] }).priorities, null);
});

test('#808 AC6: a move of a priority the project goes on working with is refused, not passed over', () => {
  const moves = [{ from: 'normal', to: 'low' }];
  const said = { priorities: ['High', 'Normal', 'Low'], moves };
  const way = 'leave it out of "priorities" to move them, or its move out of "moves"';
  assert.equal(refusalOf(said), `The project goes on working with «Normal», so its tasks keep it: ${way}`);
});

test('#808 AC6: two moves or two notes of one priority are refused, neither chosen for the person', () => {
  const twice = ['Low', 'High'].map((to, at) => ({ from: at === 0 ? 'Normal' : 'normal', to }));
  const notes = ['Any day', null].map((note, at) => ({ priority: at === 0 ? 'low' : 'Low', note }));
  assert.deepEqual(
    [refusalOf({ moves: twice }), refusalOf({ notes })],
    ['«Normal» is said twice in "moves": say it once', '«Low» is said twice in "notes": say it once'],
  );
});

test('#808 AC6: words for a priority the project is not to work with, or tasks moved to it, are refused with those it is', () => {
  const notes = [{ priority: 'Critical', note: 'The shop is down' }];
  const moves = [{ from: 'Normal', to: 'Critical' }];
  const refused = 'No priority of these is called «Critical». There are: «High» (high), «Low» (low)';
  assert.deepEqual([refusalOf({ notes }), refusalOf({ moves })], [refused, refused]);
  const held = makePrioritiesHeld([], {
    choices: new Map([['harbor', makeChoice({ ids: ['critical'], first: 'critical', notes: { critical: 'Now' } })]]),
  });
  const { priorities } = given({ notes: [{ priority: 'Critical', note: null }] }, held);
  assert.deepEqual(priorities?.notes, {});
});
