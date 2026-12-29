// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The status and the type the invented studio adds to its workspace's own when the demo is made: through the use case,
 * and gone with the example.
 */
import assert from 'node:assert/strict';
import type { WorkAsked, WorkLists } from '@vikha/domain';
import { test } from 'vitest';
import { changeWork } from '../../src/application/work.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { makeNewcomer, openExample, type MemoryCopy } from '../copying.ts';
import {
  makeMoving,
  makeStatusAdded,
  makeStatusEdited,
  makeStatusRemoved,
  makeTypeAdded,
  makeTypeEdited,
  makeTypeRemoved,
  statusCalled,
  typeCalled,
} from '../work.ts';
import { OWNERS_RIGHTS } from '../../src/domain/rights.ts';

/** The names of the statuses and types the workspace gave itself. */
function ownNames({ statuses, types }: WorkLists): (string | null)[] {
  return [...statuses, ...types].map(({ name }) => name).filter((name) => name !== null);
}

/** The change made by the workspace's owner, as a person makes it. */
async function save({ copy }: MemoryCopy, asked: WorkAsked): Promise<void> {
  const { work, plans: plan } = copy.parts();
  await changeWork({ work, plan }, asked, {
    rights: OWNERS_RIGHTS,
    by: makeNewcomer().email,
    comment: '',
    moving: makeMoving(),
  });
}

/** The names left in the lists once the example is deleted. */
async function leftOf({ copy, work }: MemoryCopy): Promise<(string | null)[]> {
  await copy.clearExample(makeNewcomer().email);
  return ownNames(work.lists);
}

/** The names left once a person adds «Testing» and «Research» beside the example's and the example is deleted. */
async function leftOnceAdded(example: MemoryCopy): Promise<(string | null)[]> {
  await save(example, makeStatusAdded());
  await save(example, makeTypeAdded());
  return leftOf(example);
}

test('AC1 AC2: the demo’s status and type are added by its owner, and say they came with the demo', async () => {
  const { work } = await openExample({ work: [makeStatusAdded(), makeTypeAdded()] });
  const said = { by: makeNewcomer().email.toLowerCase(), comment: 'Set up with the demo' };
  assert.deepEqual(ownNames(work.lists), ['Testing', 'Research']);
  assert.deepEqual(work.lines, [
    { ...said, summary: 'Added the status «Testing»' },
    { ...said, summary: 'Added the type «Research»' },
  ]);
});

test('a starting status renamed to what the example calls its own stays, the example’s kept no less until it goes', async () => {
  const example = await openExample({ work: [makeStatusAdded({ name: 'Out' }), makeTypeAdded()] });
  await save(example, makeStatusEdited(statusCalled(example.work.lists, 'Out'), { name: 'QA' }));
  await save(example, makeStatusEdited(statusCalled(example.work.lists, 'review'), { name: 'Out' }));
  assert.deepEqual(await leftOf(example), ['Out', 'QA']);
});

test('what a person adds again under the example’s name after removing the example’s is theirs', async () => {
  const example = await openExample({ work: [makeStatusAdded(), makeTypeAdded()] });
  await save(example, makeStatusRemoved(statusCalled(example.work.lists, 'Testing')));
  await save(example, makeTypeRemoved(typeCalled(example.work.lists, 'Research')));
  assert.deepEqual(await leftOnceAdded(example), ['Testing', 'Research']);
});

test('an entry a person called as the example would stays in an example made before it brought any', async () => {
  const example = await openExample({});
  assert.deepEqual(await leftOnceAdded(example), ['Testing', 'Research']);
});

test('what of the example nobody changed goes with it, saved as it was or not, and what a person changed stays', async () => {
  const work = [makeStatusAdded(), makeStatusAdded({ name: 'Out' }), makeTypeAdded(), makeTypeAdded({ name: 'Idea' })];
  const example = await openExample({ work });
  await save(example, makeStatusEdited(statusCalled(example.work.lists, 'Testing'), {}));
  await save(example, makeStatusEdited(statusCalled(example.work.lists, 'Out'), { means: 'waiting' }));
  await save(example, makeTypeEdited(typeCalled(example.work.lists, 'Idea'), { statuses: ['todo', 'done'] }));
  assert.deepEqual(await leftOf(example), ['Out', 'Idea']);
});

test('the studio has one status and one type of its own', () => {
  const [status, type] = STUDIO.work;
  const added = [
    makeStatusAdded({ name: 'With the client', means: 'waiting' }),
    makeTypeAdded({ name: 'Design review' }),
  ];
  assert.deepEqual([[status, type], STUDIO.work.length], [added, 2]);
});
