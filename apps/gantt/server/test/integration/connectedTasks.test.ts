// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Of the tasks a folder keeps only those of the site and projects connected now are shown (#235): what was read for
 * another choice may still lie there until the next pull.
 */
import assert from 'node:assert/strict';
import type { TrackerProjects } from '@vikha/domain';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import type { TrackerRead } from '../../src/domain/trackerRead.ts';
import { FakeJira, makeSiteTask } from '../jiraSite.ts';
import { ACME_READ } from '../memoryTaskCopies.ts';
import { folder } from '../serving.ts';

/** The folder a pull of these projects of Acme's site left: a task of each. */
async function pulledFor(projects: TrackerProjects = ACME_READ.projects, jira = new FakeJira()): Promise<JiraCache> {
  const cache = new JiraCache(folder());
  await jira.mirror(cache, projects).pull();
  return cache;
}

/** The keys shown where this is connected, and when they were last pulled. */
async function shown(cache: JiraCache, connected: Partial<TrackerRead>): Promise<string[]> {
  const source = new NoCredentials(cache, USUAL_SHAPE, { ...ACME_READ, ...connected });
  return [...(await source.tasks()).map(({ item }) => item.key), await source.pulledAt()];
}

test('the tasks of a site connected no more are not shown, and it was never pulled', async () => {
  assert.deepEqual(await shown(await pulledFor(), { site: 'https://lumen.example' }), ['']);
});

test('the tasks of a project let go are not shown, those of the ones still chosen are', async () => {
  const cache = await pulledFor();
  assert.deepEqual(
    [await shown(cache, { projects: ['LUM'] }), await shown(cache, { projects: [] })],
    [['LUM-1', '2026-12-03T19:40'], ['2026-12-03T19:40']],
  );
});

test('every task is shown while the same projects are chosen, in any order, and where all of them are', async () => {
  const cache = await pulledFor();
  const all = ['ACME-1', 'LUM-1', '2026-12-03T19:40'];
  assert.deepEqual(
    [await shown(cache, { projects: ['LUM', 'ACME'] }), await shown(cache, { projects: 'all' })],
    [all, all],
  );
});

test('the tasks of a project that got another key on the site stay shown under the key it was chosen by', async () => {
  const jira = new FakeJira();
  jira.tasks = [makeSiteTask('SHOP-1')];
  jira.projects = [{ id: '10001', key: 'SHOP', name: 'Acme Website' }];
  const cache = await pulledFor(['SHOP'], jira);
  cache.writeState({ ...cache.state(), chosen: 'ACME' });
  assert.deepEqual(await shown(cache, { projects: ['ACME'] }), ['SHOP-1', '2026-12-03T19:40']);
});

test('a folder a release from before left says nothing of the choice, and is shown whole until the next pull', async () => {
  const cache = await pulledFor();
  cache.writeState({ ...cache.state(), chosen: undefined });
  assert.deepEqual(await shown(cache, { projects: ['LUM'] }), ['ACME-1', 'LUM-1', '2026-12-03T19:40']);
});

test('a pull of another site forgets what was read of the one before ahead of its own first task, and never shows it', async () => {
  const cache = await pulledFor();
  const left = cache.textOf('ACME-1');
  const moved = new FakeJira();
  moved.site = 'https://lumen.example';
  moved.refusingTasks = 500;
  await assert.rejects(moved.mirror(cache, ['ACME', 'LUM']).pull());
  const keys = cache.keys();
  cache.saveText(left);
  assert.deepEqual([keys, await shown(cache, { site: 'https://lumen.example' })], [[], ['']]);
});
