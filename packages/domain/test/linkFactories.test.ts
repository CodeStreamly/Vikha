// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The factories of `links.ts`: their defaults written out, and an override that changes only its field. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { makeLink, makeLinks, makeRead, makeWaiting } from './links.ts';
import { makePlan } from './plans.ts';

/** When Dana made the link. */
const SAID = '2026-12-01T09:00';

test('the link holds the start of the first task until the second has ended, and one told in short is the same', () => {
  const { by, at, ...ends } = makeLink();
  assert.deepEqual([ends, by, at], [{ id: 'L-1', kind: 'startAfterEnd', from: 'AC-1', to: 'AC-2' }, 'dana', SAID]);
  assert.deepEqual([makeLink({ to: null }).to, makePlan().links], [null, []]);
  const [first, second] = makeLinks(['AC-1', 'startAfterEnd', 'AC-2'], ['AC-3', 'checks', 'AC-1']);
  const other = { id: 'L-2', kind: 'checks', from: 'AC-3', to: 'AC-1' };
  assert.deepEqual([first, second], [makeLink(), makeLink(other)]);
});

test('the tasks are not begun, and the links are read among them', () => {
  const tasks = makeWaiting('AC-1', 'AC-2');
  const read = makeRead(tasks, makeLink());
  assert.deepEqual(
    [tasks.map(({ key, status, cat }) => [key, status, cat]), read.item('AC-2') === tasks[1], read.of('AC-2').length],
    [
      [
        ['AC-1', 'To Do', 'todo'],
        ['AC-2', 'To Do', 'todo'],
      ],
      true,
      1,
    ],
  );
});
