// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page a sign-in comes back to: the consent window's address, and the longest page kept on the way. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CONSENT_PAGE, isPageKept, isViewNamed } from '../src/signInPages.ts';

test("the consent window's own address is /connect", () => {
  assert.equal(CONSENT_PAGE, '/connect');
});

test('a page of 2048 characters is kept, one of 2049 is not', () => {
  assert.deepEqual([isPageKept('a'.repeat(2048)), isPageKept('a'.repeat(2049))], [true, false]);
});

test('#433 AC5: a fragment that names a view of the plan is told from any other', () => {
  const fragments = [
    '#/portfolio',
    '#/project?item=prj:p1',
    '',
    '#',
    '#/',
    '#token-1',
    '#//evil.example',
    '/portfolio',
    '#token-1#/portfolio',
  ];
  assert.deepEqual(
    fragments.map((hash) => isViewNamed(hash)),
    [true, true, false, false, false, false, false, false, false],
  );
});
