// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priority the invented studio adds to its workspace's own and those it gives its website when the demo is made:
 * through their use cases, and gone with the example but for what a person made theirs.
 */
import assert from 'node:assert/strict';
import type { PriorityAsked } from '@vikha/domain';
import { test } from 'vitest';
import { changePriorities } from '../../src/application/priorities.ts';
import { USUAL_KEPT } from '../../src/domain/keptWork.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { makeNewcomer, openExample, type MemoryCopy } from '../copying.ts';
import { makePriority, makePriorityEdited, makePriorityMoved, makePriorityRemoved } from '../priorities.ts';
import { makeMoving } from '../work.ts';

/** The studio's priority, under the id memory gives it. */
const SOMEDAY = makePriority({
  ...{ id: 'new-1', name: 'Someday', color: 'blue' },
  note: 'An idea worth keeping, which nobody waits for',
});

/** The example with the studio's website, its priority and what the website works with. */
function openStudio(): Promise<MemoryCopy> {
  const { priorities, chosen } = STUDIO;
  return openExample({ priorities, chosen, owned: [...STUDIO.projects('2026-12-03')] });
}

/** The change made by the workspace's owner, as a person makes it. */
async function save({ copy }: MemoryCopy, asked: PriorityAsked): Promise<void> {
  const { work, plans: plan } = copy.parts();
  const why = { by: makeNewcomer().email, comment: '', moving: makeMoving() };
  await changePriorities({ work, plan }, asked, { rights: OWNERS_RIGHTS, ...why });
}

/** The ids of the priorities left once a person made these changes and the example was deleted. */
async function leftAfter(...changes: readonly PriorityAsked[]): Promise<string[]> {
  const example = await openStudio();
  for (const asked of changes) await save(example, asked);
  await example.copy.clearExample(makeNewcomer().email);
  return example.work.lists.priorities.map(({ id }) => id);
}

test('#808 AC1 AC2: the studio has a priority of its own, and its website works with the other three', async () => {
  const { work } = await openStudio();
  const website = {
    ids: ['high', 'normal', 'low'],
    first: 'normal',
    notes: { high: 'The site cannot open without it' },
  };
  assert.deepEqual([work.lists.priorities.at(-1), work.lists.priorities.length], [SOMEDAY, 4]);
  assert.deepEqual([...work.lists.choices.values()], [website]);
});

test('#808 AC1 AC2: both are kept by the demo’s owner, and say they came with the demo', async () => {
  const { work } = await openStudio();
  const said = { by: makeNewcomer().email.toLowerCase(), comment: 'Set up with the demo' };
  const website = 'The project «Studio website» works with the priorities «high», «normal», «low» now';
  assert.deepEqual(work.lines, [
    { ...said, summary: 'Added the priority «Someday»' },
    { ...said, summary: `${website}; a new task gets «normal»` },
  ]);
});

test('the studio’s priority and what its website chose go with the example', async () => {
  const example = await openStudio();
  await example.copy.clearExample(makeNewcomer().email);
  assert.deepEqual(example.work.lists, USUAL_KEPT);
});

test('the studio’s priority stays once a person changed it or a new task gets it, not once its place is another', async () => {
  const seen = ['high', 'normal', 'low', 'new-1'];
  const left = [
    await leftAfter(makePriorityEdited(SOMEDAY, { note: 'Ours' })),
    await leftAfter(makePriorityEdited(SOMEDAY, { first: true })),
    await leftAfter(makePriorityMoved(['new-1'], { seen })),
    await leftAfter(makePriorityRemoved({ was: SOMEDAY, to: 'low' })),
  ];
  const [usual, whole] = [seen.slice(0, 3), seen];
  assert.deepEqual(left, [whole, whole, usual, usual]);
});
