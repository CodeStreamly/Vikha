// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A change of the workspace's priorities said in words, as an agent says it: whom each word means in the lists held then,
 * what is left out staying as it is, and what would leave tasks with nobody's answer refused with how many there are.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { tasksMark } from '../../src/domain/answeredTasks.ts';
import type { PrioritiesChanged, PrioritiesHeld } from '../../src/domain/changingPriorities.ts';
import { PriorityStuckError } from '../../src/domain/priorityRefusals.ts';
import { prioritySaid, type PrioritySaid } from '../../src/domain/prioritySaid.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { makePrioritiesHeld, makePriority, makePriorityDraft, makeTasksOf } from '../priorities.ts';

/** What the change makes of the lists held, a priority it adds under `new-1`. */
const made = (said: PrioritySaid, held: PrioritiesHeld = makePrioritiesHeld()): PrioritiesChanged =>
  prioritySaid(held, said, 'new-1');

/** What is there, as a refusal lists it. */
const THERE = 'There are: «High» (high), «Normal» (normal), «Low» (low), «Critical» (critical)';

test('#808 AC6: a priority is added with what is said of it', () => {
  const { work, summary } = made({ action: 'priority.add', ...makePriorityDraft(), name: 'Later', first: true });
  assert.deepEqual(
    [work.priorities.at(-1), work.priority, summary],
    [
      { id: 'new-1', name: 'Later', color: 'blue', note: null },
      'new-1',
      'Added the priority «Later»: a new task gets it now',
    ],
  );
});

test('#808 AC6: a priority is changed by its name or its id, what is not said staying as it is', () => {
  const [renamed, noted, kept] = [
    made({ action: 'priority.edit', priority: 'critical', name: 'Urgent' }).work.priorities.at(-1),
    made({ action: 'priority.edit', priority: ' CRITICAL', color: 'amber', note: null }).work.priorities.at(-1),
    made({ action: 'priority.edit', priority: 'High', name: 'high' }).summary,
  ];
  assert.deepEqual(
    [renamed, noted, kept],
    [makePriority({ name: 'Urgent' }), makePriority({ color: 'amber', note: null }), null],
  );
});

test('#808 AC6: the priorities are put in the order said, those left out after them as they stood', () => {
  const { work } = made({ action: 'priority.move', order: ['Critical', 'low', 'critical'] });
  assert.deepEqual(
    work.priorities.map(({ id }) => id),
    ['critical', 'low', 'high', 'normal'],
  );
});

test('#808 AC6: a priority nothing is called by is refused with what there is', () => {
  assert.throws(
    () => made({ action: 'priority.edit', priority: 'P1', name: 'P2' }),
    new RefusedError(`No priority is called «P1». ${THERE}`),
  );
});

test('#808 AC6: a removal that leaves tasks with nobody’s answer is refused with how many there are', () => {
  const held = makePrioritiesHeld(makeTasksOf('critical', 'critical', 'low'));
  const ask = 'ask the person which priority they get and say it in "to"';
  assert.throws(
    () => made({ action: 'priority.remove', priority: 'Critical' }, held),
    new RefusedError(
      `The priority «Critical» has tasks (2): ${ask}. There are: «High» (high), «Normal» (normal), «Low» (low)`,
    ),
  );
  const { gets, summary } = made({ action: 'priority.remove', priority: 'Critical', to: 'High' }, held);
  assert.deepEqual(
    [held.tasks.map(gets), summary],
    [['high', 'high', null], 'Removed the priority «Critical»; its tasks go to «high»'],
  );
});

test('#821 AC2: an agent that read the tasks and says what each of them gets is not asked for one answer for all', () => {
  const held = makePrioritiesHeld(makeTasksOf('critical', 'critical', 'low'));
  const each = [
    { task: 'ACME-1', to: 'High' },
    { task: 'ACME-2', to: 'Normal' },
  ];
  const mark = tasksMark(held.tasks.slice(0, 2));
  const { gets } = made({ action: 'priority.remove', priority: 'Critical', each, mark }, held);
  assert.deepEqual(held.tasks.map(gets), ['high', 'normal', null]);
});

test('#808 AC6: one no task has goes without a word of where, and the only one never goes', () => {
  assert.equal(made({ action: 'priority.remove', priority: 'critical' }).work.priorities.length, 3);
  const alone = makePrioritiesHeld(makeTasksOf('critical'), { priorities: [makePriority()], priority: 'critical' });
  const removal = { action: 'priority.remove', priority: 'critical' } as const;
  assert.throws(() => made({ ...removal, to: 'high' }, alone), new PriorityStuckError());
  assert.throws(() => made(removal, alone), new PriorityStuckError());
});
