// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What rows of the database read together are to one another: found by the key one names, or nothing is written. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { heldUnder } from '../../src/infrastructure/database/rows.ts';

test('a row is found under the key another names, and one that is not there is told by its key', () => {
  const held = new Map([['row-1', 'ACME']]);
  assert.equal(heldUnder(held, 'row-1'), 'ACME');
  assert.throws(() => heldUnder(held, 'row-2'), /«row-2»/u);
});
