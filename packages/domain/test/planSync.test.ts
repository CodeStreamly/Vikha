// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Why a pull of the task source failed, in the kinds the server says and the page has words of its own for. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PULL_FAILURES } from '../src/planSync.ts';

test('a pull fails for one of the seven kinds the design system has words for', () => {
  assert.deepEqual(PULL_FAILURES, ['signIn', 'access', 'missing', 'busy', 'silent', 'unreadable', 'other']);
});
