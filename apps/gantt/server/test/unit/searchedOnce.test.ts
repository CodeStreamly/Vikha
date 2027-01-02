// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How much work a search is: what a task says is made ready to be compared once, however many words, names and tasks the
 * search goes through.
 *
 * @remarks
 * Counted by how often a new text is made of one that says «Quayside», never by a clock.
 */
import assert from 'node:assert/strict';
import type { GanttItem, GanttPlan } from '@vikha/domain';
import { test, vi } from 'vitest';
import type { TaskAsk } from '../../src/domain/taskAsk.ts';
import { tasksFound } from '../../src/domain/tasksFound.ts';
import { makeFindable, makeSearched, makeWritten } from '../finding.ts';
import { makeMilestone } from '../planning.ts';

/** How often a new text is made of one that holds this word while the plan is searched so. */
function timesMade(word: string, plan: GanttPlan, ask: TaskAsk): number {
  const spies = [
    vi.spyOn(String.prototype, 'normalize'),
    vi.spyOn(String.prototype, 'toLowerCase'),
    vi.spyOn(String.prototype, 'replaceAll'),
  ];
  tasksFound(plan, ask, { skip: 0, limit: 20 });
  const texts = spies.flatMap(({ mock }) => mock.contexts.map(String));
  vi.restoreAllMocks();
  return texts.filter((text) => text.toUpperCase().includes(word.toUpperCase())).length;
}

/** One task that says «Quayside» in a place alone, by the place. */
const SAID_IN: readonly (readonly [string, Partial<GanttItem>])[] = [
  ['its title', { title: 'Quayside till of the pier, charged once for each card' }],
  ['a label', { labels: ['Quayside till of the pier, charged once for each card'] }],
  ['its description', { description: 'Quayside till of the pier, charged once for each card' }],
  ['a comment', { comments: [makeWritten('Quayside till of the pier, charged once for each card')] }],
];

test.each(SAID_IN)('AC1: %s is made ready once, for nine words as for one', (_where, over) => {
  const plan = makeSearched([makeFindable('HARB-1', over)]);
  const [one, nine] = ['till', 'till of the pier charged once for each card'].map((words) =>
    timesMade('quayside', plan, { words }),
  );
  assert.deepEqual([nine, one !== 0], [one, true]);
});

test('AC1: the words of a task that lacks one of those looked for are not told apart', () => {
  const plan = makeSearched([makeFindable('HARB-1', { description: 'Quayside till of the pier' })]);
  const [lacking, none] = ['till pier mooring', 'mooring'].map((words) => timesMade('quayside', plan, { words }));
  assert.deepEqual([lacking, none !== 0], [none, true]);
});

test('AC1: with no words to look for no text is made ready', () => {
  const plan = makeSearched(SAID_IN.map(([, over], at) => makeFindable(`HARB-${String(at)}`, over)));
  assert.equal(timesMade('quayside', plan, { statuses: ['To Do'] }), 0);
});

/** A hundred names that nothing has. */
const HUNDRED = Array.from({ length: 100 }, (_, at) => `Nowhere ${String(at)}`);

test.each<[string, 'labels' | 'epics' | 'people']>([
  ['a label', 'labels'],
  ['the title of a milestone', 'epics'],
  ['the name of a person', 'people'],
])('AC2: %s is made ready once, for a hundred names as for one', (_what, filter) => {
  const plan = makeSearched(
    [makeMilestone({ key: 'HARB-1', title: 'Quayside' }), makeFindable('HARB-2', { labels: ['Quayside'] })],
    { people: [{ id: 'dev-1', name: 'Quayside', short: 'Q', norm: 40 }] },
  );
  const [one, hundred] = [HUNDRED.slice(0, 1), HUNDRED].map((names) =>
    timesMade('quayside', plan, { [filter]: names }),
  );
  assert.deepEqual([hundred, one !== 0], [one, true]);
});

test.each<[string, string, TaskAsk]>([
  ['a status', 'to do', { statuses: ['Nowhere'] }],
  ['a type', 'task', { types: ['Nowhere'] }],
  ['a priority', 'normal', { priorities: ['Nowhere'] }],
])('AC2: the word of %s is made ready for forty tasks as often as for one', (_what, word, ask) => {
  const [one, forty] = [1, 40].map((count) => {
    const items = Array.from({ length: count }, (_, at) => makeFindable(`HARB-${String(at)}`));
    return timesMade(word, makeSearched(items), ask);
  });
  assert.deepEqual([forty, one !== 0], [one, true]);
});
