// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What of a workspace's statuses and types goes with the example it started from: the entries the example added and
 * nobody changed since, but for a status what is left still needs.
 */
import assert from 'node:assert/strict';
import { USUAL_WORK, workWith, type WorkLists, type WorkType } from '@vikha/domain';
import { test } from 'vitest';
import { withoutExample } from '../../src/domain/changingWork.ts';
import { makeLumenWork, makeWorkStatus, makeWorkType } from '../work.ts';

/** What the example added: the status «Out», which means done, and a type, through these statuses. */
const EXAMPLE = ['out', 'own-type'];

/** The lists every workspace starts with, the example's status in them and these types. */
function makeStarted(...types: readonly WorkType[]): WorkLists {
  const out = makeWorkStatus({ id: 'out', name: 'Out', means: 'done' });
  const start = workWith(USUAL_WORK, { list: 'statuses', entry: out });
  return types.reduce((held, entry) => workWith(held, { list: 'types', entry }), start);
}

test('the example’s status that means done and its type through it both go, and all else stays', () => {
  const held = makeStarted(makeWorkType({ statuses: ['todo', 'out'] }));
  assert.deepEqual([withoutExample(held, EXAMPLE), withoutExample(held, [])], [USUAL_WORK, held]);
});

test('a status of the example stays while a type that is left names it, though work could finish without it', () => {
  const own = makeWorkType({ id: 'mine', name: 'Shoot', statuses: ['todo', 'done', 'out'] });
  const held = makeStarted(makeWorkType(), own);
  assert.deepEqual(withoutExample(held, EXAMPLE), makeStarted(own));
});

test('what work cannot do without stays, whoever added it', () => {
  const held = makeLumenWork();
  const { statuses, types } = withoutExample(held, ['ideas', 'cut', 'aired', 'shoot', 'epic']);
  assert.deepEqual([statuses.map(({ id }) => id), types], [['ideas', 'aired'], held.types]);
  assert.deepEqual(withoutExample(USUAL_WORK, ['done']), USUAL_WORK);
});
