// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which tasks a pull fetches whole (#410) and how many at a time: one that came back, one kept while its project was
 * not found and the fields asked changed meanwhile.
 */
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { JiraApi } from '../../src/infrastructure/atlassian/jira.ts';
import { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import type { Send } from '../../src/infrastructure/http.ts';
import { acmeTasks, FakeJira, makeSiteTask } from '../jiraSite.ts';
import { folder } from '../serving.ts';

test('the tasks are fetched six at a time', async () => {
  const jira = new FakeJira();
  jira.tasks = acmeTasks(8, 0);
  const waiting: number[] = [];
  let sent = 0;
  const send: Send = async (request) => {
    waiting.push((sent += 1));
    await setImmediate();
    sent -= 1;
    return jira.send(request);
  };
  const api = new JiraApi({ ...jira.fakeAccount(), send }, ['ACME']);
  await new JiraMirror(api, new JiraCache(folder()), () => '2026-12-03T19:40').pull();
  assert.deepEqual([Math.max(...waiting), jira.fetched().length], [6, 8]);
});

test('a task gone from the site and back as it was is fetched again', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.tasks = [makeSiteTask('ACME-1')];
  await mirror.pull();
  jira.tasks = [makeSiteTask('ACME-1'), makeSiteTask('LUM-1')];
  const since = jira.asked.length;
  await mirror.pull();
  assert.deepEqual([jira.fetched(since), new JiraCache(cache).keys()], [['LUM-1'], ['ACME-1', 'LUM-1']]);
});

test('a task kept while its project is not found is fetched once it is, where the fields asked changed meanwhile', async () => {
  const [jira, root] = [new FakeJira(), folder()];
  const [mirror, cache, both] = [jira.mirror(root, ['ACME', 'LUM']), new JiraCache(root), jira.projects];
  await mirror.pull();
  cache.writeState({ ...cache.state(), fields: 'summary' });
  jira.projects = both.slice(0, 1);
  await mirror.pull();
  const held = [cache.keys(), Object.keys(cache.state().updated ?? {})];
  jira.projects = both;
  const since = jira.asked.length;
  await mirror.pull();
  assert.deepEqual([held, jira.fetched(since)], [[['ACME-1', 'LUM-1'], ['ACME-1']], ['LUM-1']]);
});
