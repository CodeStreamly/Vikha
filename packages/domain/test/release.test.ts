// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The last release's version, as release-please writes it: a plain release, which the version after it is made from. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LAST_RELEASE } from '../src/release.ts';
import { developmentOf, isNewer, isRelease } from '../src/semver.ts';

test('the last release is a released version, and the code after it is newer', () => {
  assert.deepEqual([isRelease(LAST_RELEASE), isNewer(developmentOf(LAST_RELEASE), LAST_RELEASE)], [true, true]);
});
