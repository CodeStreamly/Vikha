// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The word a refused save of the copy's sign-in client carries on the wire (#237): a page kept open over an update
 * reads the one it was built with, so the word itself stays.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { NO_SECRET_KEPT } from '../src/copySignIn.ts';

test('a save refused for want of a secret is told by the same word on both sides', () => {
  assert.equal(NO_SECRET_KEPT, 'no-secret');
});
