// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the folder of a tracker's tasks hands to the copy that lasts, and at which pull it says it stands while others keep
 * theirs first (#235).
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { LastingFolder } from '../../src/infrastructure/atlassian/lastingFolder.ts';
import { FolderLine } from '../../src/infrastructure/folderLine.ts';
import { StoppedMoment } from '../access.ts';
import { ACME_READ, makePull, MemoryTaskCopies } from '../memoryTaskCopies.ts';
import { folder } from '../serving.ts';

/** A folder a pull left with these tasks, over this copy, and its line, which stood at the seventh pull. */
function makeLasting(copies: MemoryTaskCopies, keys: readonly string[]): { lasting: LastingFolder; line: FolderLine } {
  const cache = new JiraCache(folder());
  for (const key of keys) cache.saveText(JSON.stringify({ key }));
  cache.writeState({ updated: Object.fromEntries(keys.map((key) => [key, '2026-12-03T12:00:00.000+0200'])) });
  const line = new FolderLine(new StoppedMoment());
  line.stands = 7;
  return { lasting: new LastingFolder({ folder: cache, copies, line, readFor: ACME_READ }), line };
}

/** The pull the line says the folder stands at, after one that brought these tasks is joined with the one kept before it. */
async function standsAfterJoining(brought: readonly string[]): Promise<number> {
  const copies = new MemoryTaskCopies();
  await copies.keep(makePull(['LUM-1'], { state: '{}' }));
  const { lasting, line } = makeLasting(copies, ['LUM-1', ...brought]);
  await lasting.join({ pull: 0, state: {}, brought });
  return line.stands;
}

test('the first pull kept holds every task of the folder, also those this pull did not bring', async () => {
  const copies = new MemoryTaskCopies();
  const { lasting } = makeLasting(copies, ['ACME-1', 'LUM-1']);
  await lasting.keep({ pull: 0, brought: ['ACME-1'] });
  assert.deepEqual([...copies.held.keys()], ['ACME-1', 'LUM-1']);
});

test('a folder joined with another pull stands at that one only when nothing of its own is left to keep', async () => {
  assert.deepEqual([await standsAfterJoining(['ACME-1']), await standsAfterJoining([])], [7, 1]);
});
