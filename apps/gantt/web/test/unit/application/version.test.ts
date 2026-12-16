// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The version as Settings shows it: the server's answer without its problem, and when an update has ended.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasEnded, shownVersion } from '../../../src/application/version.ts';
import { serverUpdates } from '../../fixtures.ts';

void test('Settings is shown everything the server answered but the problem', () => {
  const shown = shownVersion(serverUpdates({ problem: 'the registry could not be reached' }));
  assert.deepEqual(Object.keys(shown), [
    'current',
    'build',
    'builtAt',
    'notesUrl',
    'by',
    'latest',
    'guideUrl',
    'update',
  ]);
  assert.equal(shown.latest?.version, '1.5.0');
});

void test('a hosted copy that says nothing of updates is shown only its version', () => {
  const hosted = { current: '1.4.0', build: 'abc1234', builtAt: '', problem: null };
  assert.deepEqual(shownVersion(hosted), { current: '1.4.0', build: 'abc1234', builtAt: '' });
});

void test('an update has ended once done or rolled back, not while a step runs or when none ran', () => {
  assert.deepEqual(
    [
      hasEnded({ outcome: 'done', from: '1.4.0' }),
      hasEnded({ outcome: 'rolledBack', version: '1.5.0' }),
      hasEnded({ step: 'backup', version: '1.5.0' }),
      hasEnded(null),
      hasEnded(undefined),
    ],
    [true, true, false, false, false],
  );
});
