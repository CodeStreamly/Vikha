// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a person may say of a task so that a check leaves it alone, in the words the page sends and the server keeps. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ITEM_MARKS } from '../src/decisions.ts';

test('a task is marked as living without a date or as the whole team’s, in the design system’s words, and as nothing else', () => {
  assert.deepEqual(ITEM_MARKS, ['noDate', 'shared']);
});
