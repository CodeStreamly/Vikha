// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What tells each project outlives a return to the release before (#410), which drops it from the state it writes: over
 * a fake network, that release's own pull stood in for by the state it leaves.
 */
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import {
  acmeTasks,
  EACH,
  type FakeJira,
  FROM_BEFORE,
  IN_SHOP,
  leaveFromBefore,
  makeProjectField,
  makeSiteTask,
  OWN,
  pulled,
  SHOP,
  siteWith,
} from '../jiraSite.ts';
import { folder } from '../serving.ts';

/** Both projects told, Acme's by the field and Lumen Works's by itself; then every task of the latter alone carries it. */
async function siteTold(cache: string): Promise<FakeJira> {
  const jira = siteWith(makeProjectField());
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1', SHOP)];
  return jira;
}

/** Lumen Works's task where the field tells its project. */
const LUM_IN_SHOP = ['LUM-1', ...IN_SHOP.slice(1)];

test('after a return to the release before each project is told as it was', async () => {
  const cache = folder();
  const jira = await siteTold(cache);
  leaveFromBefore(cache, ['ACME-1', 'LUM-1']);
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), EACH);
});

test('a field the site calls otherwise tells no project after a return, though the release before read it', async () => {
  const [jira, cache] = [siteWith(makeProjectField({ name: 'Budget' })), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  leaveFromBefore(cache, ['ACME-1', 'LUM-1']);
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'], FROM_BEFORE)), OWN);
});

test('a Jira project the release before read first is told as that release told it, the others as they were', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  jira.tasks = [makeSiteTask('LUM-1')];
  await jira.mirror(cache, ['LUM']).pull();
  leaveFromBefore(cache, ['ACME-1', 'ACME-2', 'LUM-1']);
  jira.tasks = [...acmeTasks(2, 1), makeSiteTask('LUM-1', SHOP)];
  const tasks = await pulled(jira.mirror(cache, ['ACME', 'LUM'], FROM_BEFORE));
  assert.deepEqual(tasks, [IN_SHOP, ['ACME-2', null, undefined], OWN[1]]);
});

test('what was told on another site is not taken for this one', async () => {
  const cache = folder();
  const jira = await siteTold(cache);
  const kept = { site: 'https://lumen.example', ways: { 10002: { by: 'own' } } };
  writeFileSync(join(cache, 'projects.json'), JSON.stringify(kept));
  leaveFromBefore(cache, ['ACME-1', 'LUM-1']);
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), [IN_SHOP, LUM_IN_SHOP]);
});

test('a site the release before left for another is told as it was once it is read again', async () => {
  const cache = folder();
  const jira = await siteTold(cache);
  leaveFromBefore(cache, ['ACME-1'], 'https://lumen.example');
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), EACH);
});

test('with the state lost each project is told as it was, and is kept so by a pull a person said the way of', async () => {
  const cache = folder();
  const jira = await siteTold(cache);
  rmSync(join(cache, 'state.json'));
  await jira.mirror(cache, ['ACME', 'LUM'], { ...FROM_BEFORE, way: { by: 'own' } }).pull();
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), EACH);
});

test('with the file of them lost each project is told as the state says', async () => {
  const cache = folder();
  const jira = await siteTold(cache);
  rmSync(join(cache, 'projects.json'));
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), EACH);
});

/** Writes this text as the file of them, one nobody may read when `mode` says so. */
function spoil(cache: string, text: string, mode = 0o600): void {
  writeFileSync(join(cache, 'projects.json'), text, { mode });
}

test.each([
  ['that is no JSON', '{"site":', 0o600, 'SyntaxError'],
  ['of another shape', '{"site": 1}', 0o600, 'ZodError'],
  ['that cannot be read', '{}', 0o000, 'Error'],
])('a file of them %s is as none: the log says so and the pull goes on', async (_said, text, mode, why) => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  leaveFromBefore(cache, ['ACME-1', 'LUM-1']);
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1', SHOP)];
  spoil(cache, text, mode);
  const log = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const tasks = await pulled(jira.mirror(cache, ['ACME', 'LUM']));
  const [first] = log.mock.calls.map(([line]) => line);
  log.mockRestore();
  assert.deepEqual(
    [tasks, first],
    [[IN_SHOP, LUM_IN_SHOP], `What tells each Jira project was not read and is decided again: ${why}\n`],
  );
});
