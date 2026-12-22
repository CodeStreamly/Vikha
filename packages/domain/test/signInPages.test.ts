// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page a sign-in comes back to: the consent window's address, and the longest page kept on the way. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CONSENT_PAGE, isPageKept } from '../src/signInPages.ts';

test("the consent window's own address is /connect", () => {
  assert.equal(CONSENT_PAGE, '/connect');
});

test('a page of 2048 characters is kept, one of 2049 is not', () => {
  assert.deepEqual([isPageKept('a'.repeat(2048)), isPageKept('a'.repeat(2049))], [true, false]);
});
