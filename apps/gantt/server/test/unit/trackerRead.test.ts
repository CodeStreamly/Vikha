// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace reads its tracker for (#235): the same site and the same projects, however they were chosen. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isSameRead } from '../../src/domain/trackerRead.ts';
import { ACME_READ } from '../memoryTaskCopies.ts';

test('the same projects of the same site are the same read in any order; another site, fewer projects or all are not', () => {
  const others = [
    { ...ACME_READ, projects: ['LUM', 'ACME'] },
    { ...ACME_READ, site: 'https://lumen.example' },
    { ...ACME_READ, projects: ['ACME'] },
    { ...ACME_READ, projects: 'all' as const },
  ];
  assert.deepEqual(
    others.map((other) => isSameRead(ACME_READ, other)),
    [true, false, false, false],
  );
});
