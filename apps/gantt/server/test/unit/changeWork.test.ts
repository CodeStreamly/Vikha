// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who a change to the statuses and types is kept under: the address of the one who made it, in one spelling. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changeWork } from '../../src/application/work.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWork } from '../memoryWork.ts';
import { makeStatusAdded } from '../work.ts';

test('a change is kept under its maker’s address in small letters, with their reason', async () => {
  const store = new MemoryWork();
  const changer = { projects: 'all', by: makeEmail().toUpperCase(), comment: 'Agreed' } as const;
  await changeWork(store, makeStatusAdded(), changer);
  assert.deepEqual(store.lines, [{ by: makeEmail(), comment: 'Agreed', summary: 'Added the status «Testing»' }]);
});

test('what the example adds is kept as the example’s', async () => {
  const store = new MemoryWork();
  const changer = { projects: 'all', by: makeEmail(), comment: '', isExample: true } as const;
  await changeWork(store, makeStatusAdded(), changer);
  assert.deepEqual([...store.example], ['new-1']);
});
