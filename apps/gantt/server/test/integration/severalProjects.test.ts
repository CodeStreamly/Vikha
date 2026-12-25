// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Several projects of one Jira pulled into the cache over a fake network (#410): each read in one search, a project the
 * account may no longer see told and its tasks kept, one taken out of the choice gone with its tasks.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import type { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import { FakeJira, makeSiteTask } from '../jiraSite.ts';
import { folder } from '../serving.ts';

/** The keys of the tasks a mirror gives. */
async function keysOf(mirror: JiraMirror): Promise<string[]> {
  return (await mirror.tasks()).map(({ item }) => item.key);
}

/** What the page is told of the last pull: when, and why it did not read everything. */
async function toldBy(mirror: JiraMirror): Promise<unknown[]> {
  return [await mirror.pulledAt(), (await mirror.pullState())?.failure];
}

test('#410 AC1: the projects chosen are read together, each key in quotes, links and parents between them kept', async () => {
  const jira = new FakeJira();
  const links = [{ type: { name: 'Blocks' }, outwardIssue: { key: 'LUM-1' } }];
  jira.tasks = [makeSiteTask('ACME-1', { issuelinks: links }), makeSiteTask('LUM-1', { parent: { key: 'ACME-1' } })];
  const mirror = jira.mirror(folder(), ['ACME', 'LUM', 'ACME']);
  await mirror.pull();
  const tasks = await mirror.tasks();
  assert.deepEqual(
    [jira.searches(), tasks.map(({ item, project }) => [item.key, project, item.blocks, item.parent])],
    [
      ['project in ("ACME", "LUM") ORDER BY key ASC'],
      [
        ['ACME-1', 'Acme Website', ['LUM-1'], null],
        ['LUM-1', 'Lumen App', [], 'ACME-1'],
      ],
    ],
  );
  assert.deepEqual(await toldBy(mirror), ['2026-12-03T19:40', null]);
});

test('#410 AC1: every project the account may see is read, page after page, one that comes later too', async () => {
  const jira = new FakeJira();
  jira.pageSize = 1;
  const mirror = jira.mirror(folder(), 'all');
  await mirror.pull();
  const before = await keysOf(mirror);
  jira.projects = [...jira.projects, { id: '10003', key: 'WEB', name: 'Lumen Web' }];
  jira.tasks = [...jira.tasks, makeSiteTask('WEB-1')];
  await mirror.pull();
  assert.deepEqual(
    [before, await keysOf(mirror)],
    [
      ['ACME-1', 'LUM-1'],
      ['ACME-1', 'LUM-1', 'WEB-1'],
    ],
  );
});

test('more than fifty projects chosen are asked for fifty at a time', async () => {
  const jira = new FakeJira();
  const keys = Array.from({ length: 51 }, (_one, index) => `P${String(index)}`);
  jira.projects = keys.map((key, index) => ({ id: String(index), key, name: key }));
  jira.tasks = [makeSiteTask('P0-1'), makeSiteTask('P50-1')];
  const mirror = jira.mirror(folder(), keys);
  await mirror.pull();
  const asked = jira.asked.map(({ url }) => new URL(url)).filter(({ pathname }) => pathname.endsWith('/search'));
  assert.deepEqual(
    [asked.map(({ searchParams }) => searchParams.getAll('keys').length), asked[0]?.searchParams.get('maxResults')],
    [[50, 1], '100'],
  );
  assert.deepEqual(
    [await keysOf(mirror), await toldBy(mirror)],
    [
      ['P0-1', 'P50-1'],
      ['2026-12-03T19:40', null],
    ],
  );
});

test('a chosen project no longer visible is told, the others are read and its tasks stay as they were', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  const both = jira.projects;
  jira.projects = both.slice(0, 1);
  jira.tasks = [makeSiteTask('ACME-2'), makeSiteTask('LUM-1')];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  assert.deepEqual(
    [await keysOf(mirror), (await mirror.tasks()).map(({ project }) => project), await toldBy(mirror)],
    [
      ['ACME-2', 'LUM-1'],
      ['Acme Website', 'Lumen App'],
      ['2026-12-03T19:40', 'part'],
    ],
  );
  await mirror.pull();
  jira.projects = both;
  const since = jira.asked.length;
  await mirror.pull();
  assert.deepEqual([jira.fetched(since), await toldBy(mirror)], [[], ['2026-12-03T19:40', null]]);
});

test('a project no longer visible that has no task yet, and one with a longer key, take no task of another', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  jira.projects = [...jira.projects, { id: '10003', key: 'LUMEN', name: 'Lumen Web' }];
  jira.tasks = [makeSiteTask('ACME-1'), makeSiteTask('LUMEN-1')];
  await jira.mirror(cache, ['ACME', 'LUMEN']).pull();
  jira.projects = jira.projects.slice(0, 1);
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  assert.deepEqual([await keysOf(mirror), await toldBy(mirror)], [['ACME-1'], ['2026-12-03T19:40', 'part']]);
});

test('a project read under another key keeps no task under the one it had', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  const renamed = { id: '10002', key: 'LAPP', name: 'Lumen App' };
  jira.projects = [...jira.projects.slice(0, 1), renamed];
  jira.tasks = [makeSiteTask('ACME-1'), makeSiteTask('LAPP-1')];
  const mirror = jira.mirror(cache, ['ACME', 'LUM', 'LAPP']);
  await mirror.pull();
  assert.deepEqual(await keysOf(mirror), ['ACME-1', 'LAPP-1']);
});

test.each([[['ACME', 'LUM']], ['all' as const]])(
  'when none of the projects %j is found the pull fails as of a missing project, and nothing is dropped',
  async (projects) => {
    const [jira, cache] = [new FakeJira(), folder()];
    await jira.mirror(cache, projects).pull();
    jira.projects = [];
    const mirror = jira.mirror(cache, projects);
    await assert.rejects(mirror.pull(), {
      name: 'NoProjectError',
      message: 'None of the chosen projects is one the account may see',
    });
    assert.deepEqual(
      [await keysOf(mirror), await toldBy(mirror)],
      [
        ['ACME-1', 'LUM-1'],
        ['2026-12-03T19:40', 'missing'],
      ],
    );
  },
);

test('a project taken out of the choice goes with its tasks, those of a pull that never ended too', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  await jira.mirror(cache, ['LUM']).pull();
  const stopped = jira.mirror(cache, ['LUM']);
  jira.tasks = [...jira.tasks, makeSiteTask('LUM-2'), makeSiteTask('LUM-3', { timespent: 60 })];
  await assert.rejects(stopped.pull());
  const mirror = jira.mirror(cache, ['ACME']);
  await mirror.pull();
  assert.deepEqual([await keysOf(mirror), await toldBy(mirror)], [['ACME-1'], ['2026-12-03T19:40', null]]);
});

test('a task moved to another project is read once, under the key it has there', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.tasks = [makeSiteTask('LUM-1'), makeSiteTask('LUM-2', { summary: 'ACME-1' }, 'b')];
  const since = jira.asked.length;
  await mirror.pull();
  assert.deepEqual([await keysOf(mirror), jira.fetched(since)], [['LUM-1', 'LUM-2'], ['LUM-2']]);
});

test('the projects a site refuses to list for another reason than having none fail the pull by that reason', async () => {
  const jira = new FakeJira();
  jira.refusing = 401;
  const mirror = jira.mirror(folder(), ['ACME']);
  await assert.rejects(mirror.pull(), { name: 'HttpStatusError', status: 401 });
  assert.deepEqual(await toldBy(mirror), ['', 'signIn']);
});

test('a site that does not say which page of projects is the last is read by how many there are', async () => {
  const jira = new FakeJira();
  jira.pageSize = 1;
  jira.isSayingLast = false;
  const mirror = jira.mirror(folder(), 'all');
  await mirror.pull();
  const pages = jira.asked.filter(({ url }) => url.includes('/project/search')).length;
  assert.deepEqual([await keysOf(mirror), pages], [['ACME-1', 'LUM-1'], 2]);
});

test('a failed pull after one that read a part is told by its own kind, and the part again once it is read', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  jira.projects = jira.projects.slice(0, 1);
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.refusing = 401;
  await assert.rejects(mirror.pull());
  const failed = await toldBy(mirror);
  jira.refusing = null;
  await mirror.pull();
  assert.deepEqual([failed[1], (await toldBy(mirror))[1]], ['signIn', 'part']);
});

test('a pull that read a part leaves no kind of failure a release before does not know', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  jira.projects = jira.projects.slice(0, 1);
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  assert.equal(new JiraCache(cache).state().failure, undefined);
});

test('every project is read up to fifty pages; a site with more of them fails as one that does not answer', async () => {
  const jira = new FakeJira();
  jira.pageSize = 1;
  jira.projects = Array.from({ length: 50 }, (_one, index) => ({
    id: String(index),
    key: `P${String(index)}`,
    name: 'P',
  }));
  jira.tasks = [];
  const [whole, longer] = [jira.mirror(folder(), 'all'), jira.mirror(folder(), 'all')];
  await whole.pull();
  jira.projects = [...jira.projects, { id: '50', key: 'P50', name: 'P' }];
  await assert.rejects(longer.pull(), {
    name: 'EndlessListError',
    message: 'The list goes on past the pages read of it',
  });
  const pages = jira.asked.filter(({ url }) => url.includes('/project/search')).length;
  assert.deepEqual([(await toldBy(whole))[1], (await toldBy(longer))[1], pages], [null, 'silent', 100]);
});

test('the line of a pull says how many of the chosen projects it missed, by no name, and nothing when none', async () => {
  const written = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  await new FakeJira().mirror(folder(), ['ACME', 'LUM']).pull();
  await new FakeJira().mirror(folder(), ['ACME', 'GONE', 'LOST']).pull();
  const lines = written.mock.calls.map(([line]) => line);
  written.mockRestore();
  assert.deepEqual(lines, [
    'Jira pulled: 2 items, 2 fetched, 0 removed\n',
    'Jira pulled in part, 2 of the chosen projects not found: 1 items, 1 fetched, 0 removed\n',
  ]);
});
