// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The items a cache folder keeps (#410), told by their files' names over a system that lists a folder in another order;
 * an item is kept under a key as Jira writes one, and under nothing else.
 */
import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import type * as Files from 'node:fs';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { folder } from '../serving.ts';

vi.mock('node:fs', async (original) => {
  const files = await original<typeof Files>();
  return { ...files, readdirSync: (path: string) => files.readdirSync(path).reverse() };
});

test('the items kept are in the order of their files’ names, and no other file of the folder is one', () => {
  const [root, keys] = [folder(), ['ACME-1', 'ACME-10', 'LUM-1']];
  const cache = new JiraCache(root);
  for (const key of keys) cache.save({ key });
  for (const left of ['.ACME-2.tmp', '._ACME-1.json', '.DS_Store', 'notes.txt'])
    writeFileSync(join(root, 'items', left), '');
  assert.deepEqual(cache.keys(), ['ACME-1', 'ACME-10', 'LUM-1']);
});

test.for(['ACME/../../ACME-1', 'ACME/1-1', 'ACME', 'ACME-', '-1', 'ACME-1.json', 'acme-1', ''])(
  'an item whose key is «%s», no key of a Jira task, is not kept, and no file is written for it',
  (key) => {
    const root = folder();
    const cache = new JiraCache(root);
    assert.throws(() => {
      cache.save({ key });
    }, /"key"/u);
    assert.deepEqual([readdirSync(root), readdirSync(join(root, 'items'))], [['items'], []]);
  },
);

test('an item is kept under a key with digits and underscores in its project', () => {
  const cache = new JiraCache(folder());
  for (const key of ['R2D2-7', 'MY_PLAN-10']) cache.save({ key });
  assert.deepEqual(cache.keys(), ['MY_PLAN-10', 'R2D2-7']);
});
