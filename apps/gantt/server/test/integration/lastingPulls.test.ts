// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The pulls of a tracker by two servers at once (#235): neither loses what the other brought, one that failed costs
 * nothing but its own failure, and one read for what the workspace no longer reads is dropped.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import type { LastingTasks } from '../../src/infrastructure/atlassian/lasting.ts';
import { FolderLine } from '../../src/infrastructure/folderLine.ts';
import { StoppedMoment } from '../access.ts';
import { FakeJira, makeProjectField, makeSiteTask } from '../jiraSite.ts';
import { machine, titles } from '../machines.ts';
import { MemoryTaskCopies } from '../memoryTaskCopies.ts';
import { folder, KeptReports } from '../serving.ts';

/** Two servers level with one pull of both tasks, each reading the site as it stood at a moment of its own. */
interface Two {
  readonly copies: MemoryTaskCopies;
  readonly sites: readonly [FakeJira, FakeJira];
  readonly servers: readonly [LastingTasks, LastingTasks];
  readonly reporter: KeptReports;
}

/** Two servers, each with these tasks to begin with. */
async function twoServers(tasks = [makeSiteTask('ACME-1'), makeSiteTask('LUM-1')]): Promise<Two> {
  const [copies, reporter] = [new MemoryTaskCopies(), new KeptReports()];
  const sites = [new FakeJira(), new FakeJira()] as const;
  for (const site of sites) [site.tasks, site.fields] = [tasks, [makeProjectField()]];
  const servers = [machine(sites[0], copies), machine(sites[1], copies, { reporter })] as const;
  await servers[0].pull();
  await servers[1].tasks();
  return { copies, sites, servers, reporter };
}

/** The second server's pull begun, and what is done while its site is slow to answer, before it goes on. */
async function whileSlow({ sites, servers }: Two, meanwhile: () => Promise<unknown>): Promise<void> {
  const [slow, before] = [Promise.withResolvers<undefined>(), sites[1].asked.length];
  sites[1].answering = slow.promise;
  const pulling = servers[1].pull();
  await vi.waitUntil(() => sites[1].asked.length > before);
  await meanwhile();
  slow.resolve(undefined);
  await pulling;
}

test('a pull that fails while a longer one goes on costs it nothing: every server has what the longer one brought', async () => {
  const two = await twoServers();
  two.sites[0].refusing = 401;
  two.sites[1].tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  await whileSlow(two, () => assert.rejects(two.servers[0].pull()));
  const third = machine(two.sites[0], two.copies);
  assert.deepEqual(
    [await titles(third), await third.pullState()],
    [['ACME-1 Shop window', 'LUM-1 LUM-1'], { source: 'Jira', failure: null }],
  );
});

test('a pull kept second keeps what the first brought and what it brought itself, each task by its later change', async () => {
  const two = await twoServers([makeSiteTask('ACME-1'), makeSiteTask('ACME-2'), makeSiteTask('LUM-1')]);
  two.sites[0].tasks = [
    makeSiteTask('ACME-1', { summary: 'First, later' }, 'c'),
    makeSiteTask('ACME-2', { summary: 'First, earlier' }, 'b'),
    makeSiteTask('LUM-1'),
  ];
  two.sites[1].tasks = [
    makeSiteTask('ACME-1', { summary: 'Second, earlier' }, 'b'),
    makeSiteTask('ACME-2', { summary: 'Second, later' }, 'c'),
    makeSiteTask('LUM-1', { summary: 'Second alone' }, 'b'),
  ];
  await whileSlow(two, () => two.servers[0].pull());
  const all = ['ACME-1 First, later', 'ACME-2 Second, later', 'LUM-1 Second alone'];
  assert.deepEqual([await titles(two.servers[1]), await titles(machine(two.sites[0], two.copies))], [all, all]);
});

test('of two changes of a task the later is told by the moment each names, whatever zone it is written in', async () => {
  const two = await twoServers();
  const [earlier, later] = ['2026-12-03T10:00:00.000+0200', '2026-12-03T09:30:00.000+0000'];
  two.sites[0].tasks = [makeSiteTask('ACME-1', { summary: 'First, earlier' }, earlier), makeSiteTask('LUM-1')];
  two.sites[1].tasks = [makeSiteTask('ACME-1', { summary: 'Second, later' }, later), makeSiteTask('LUM-1')];
  await whileSlow(two, () => two.servers[0].pull());
  assert.deepEqual(await titles(machine(two.sites[0], two.copies)), ['ACME-1 Second, later', 'LUM-1 LUM-1']);
});

test('a pull that read other fields of the tasks than the one kept first is not joined with it: it is kept whole', async () => {
  const two = await twoServers();
  two.sites[0].fields = [];
  two.sites[0].tasks = [makeSiteTask('ACME-1'), makeSiteTask('ACME-3'), makeSiteTask('LUM-1')];
  two.sites[1].tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  await whileSlow(two, () => two.servers[0].pull());
  const all = ['ACME-1 Shop window', 'LUM-1 LUM-1'];
  assert.deepEqual([two.copies.pull, await titles(machine(two.sites[0], two.copies))], [3, all]);
});

test('of two pulls joined, a task either found gone is gone, and one either found new is there', async () => {
  const two = await twoServers([makeSiteTask('ACME-1'), makeSiteTask('ACME-2'), makeSiteTask('LUM-1')]);
  two.sites[0].tasks = [makeSiteTask('ACME-2', {}, 'b'), makeSiteTask('ACME-3'), makeSiteTask('LUM-1')];
  two.sites[1].tasks = [makeSiteTask('ACME-1'), makeSiteTask('LUM-1'), makeSiteTask('LUM-2')];
  await whileSlow(two, () => two.servers[0].pull());
  const all = ['ACME-3 ACME-3', 'LUM-1 LUM-1', 'LUM-2 LUM-2'];
  assert.deepEqual([await titles(two.servers[1]), await titles(machine(two.sites[0], two.copies))], [all, all]);
});

test('a settings save that changes the projects while a pull goes on drops it: its tasks are kept and drawn nowhere', async () => {
  const two = await twoServers();
  const now = { site: 'https://acme.example', projects: ['LUM'] };
  two.sites[1].tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  await assert.rejects(
    whileSlow(two, () => {
      two.copies.readFor = now;
      return Promise.resolve();
    }),
    {
      name: 'ReadOtherwiseError',
      message: 'the tracker was connected otherwise while its tasks were read: read them again',
    },
  );
  assert.deepEqual(await titles(machine(two.sites[1], two.copies, { projects: ['LUM'] })), ['LUM-1 LUM-1']);
  assert.deepEqual(
    [two.copies.held.get('ACME-1')?.pull, await titles(two.servers[1])],
    [1, ['ACME-1 ACME-1', 'LUM-1 LUM-1']],
  );
});

test('the first pull of all, dropped for a save of the settings, is never put in as the first of what they say now', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  const line = new FolderLine(new StoppedMoment());
  copies.readFor = { site: 'https://acme.example', projects: ['LUM'] };
  await assert.rejects(machine(jira, copies, { root, line }).pull(), { name: 'ReadOtherwiseError' });
  const now = await titles(machine(jira, copies, { root, line, projects: ['LUM'] }));
  assert.deepEqual([now, copies.pull], [[], 0]);
});

test('two pulls of one folder asked for by the parts before a save and the parts after it are one after the other', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  const line = new FolderLine(new StoppedMoment());
  const [before, after] = [machine(jira, copies, { root, line }), machine(jira, copies, { root, line })];
  await Promise.all([before.pull(), after.pull()]);
  assert.deepEqual(
    [jira.fetched(), copies.calls.filter((call) => call.startsWith('keep'))],
    [['ACME-1', 'LUM-1'], ['keep ACME-1 LUM-1']],
  );
});

test('a pull that found the same tasks in another order is no new pull: only its time is told, and no task is sent again', async () => {
  const two = await twoServers();
  two.sites[0].minute = '2026-12-03T19:55';
  two.sites[0].tasks = [makeSiteTask('LUM-1'), makeSiteTask('ACME-1')];
  await two.servers[0].pull();
  const third = machine(two.sites[1], two.copies);
  assert.deepEqual([await third.pulledAt(), two.copies.pull], ['2026-12-03T19:55', 1]);
});

test('a pull that found what another kept meanwhile is no new pull: the server stands at the one kept', async () => {
  const two = await twoServers();
  const found = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  for (const site of two.sites) site.tasks = found;
  await whileSlow(two, () => two.servers[0].pull());
  assert.deepEqual([await two.servers[1].standing(), two.copies.pull], [2, 2]);
});

test('a task a pull found gone is gone, though it brought nothing and another pull was kept before it', async () => {
  const two = await twoServers();
  two.sites[0].tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  two.sites[1].tasks = [makeSiteTask('ACME-1')];
  await whileSlow(two, () => two.servers[0].pull());
  assert.deepEqual(await titles(machine(two.sites[0], two.copies)), ['ACME-1 Shop window']);
});

test('a pull that failed is no new pull: why it failed is told, and no server takes the tasks again', async () => {
  const two = await twoServers();
  two.sites[0].refusing = 401;
  await assert.rejects(two.servers[0].pull());
  assert.equal(two.copies.pull, 1);
});

test('a pull that others come before three times is reported and left: the next one brings what it found', async () => {
  const two = await twoServers();
  two.copies.overtaken = 3;
  two.sites[1].tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  await two.servers[1].pull();
  const left = two.copies.held.get('ACME-1')?.pull;
  await two.servers[1].pull();
  assert.deepEqual([left, await titles(machine(two.sites[0], two.copies))], [1, ['ACME-1 Shop window', 'LUM-1 LUM-1']]);
  assert.deepEqual(two.reporter.reports, [
    [new Error('A pull was not kept: others came first 3 times'), { action: 'keep the tasks pulled' }],
  ]);
});

test('what tells a project stays as the pull kept first decided it, whatever the second decided', async () => {
  const two = await twoServers([]);
  const [own, field] = [makeSiteTask('ACME-1'), { customfield_10044: { id: '7', value: 'Shop' } }];
  two.sites[0].tasks = [own];
  two.sites[1].tasks = [own, makeSiteTask('ACME-2', field), makeSiteTask('ACME-3', field)];
  await whileSlow(two, () => two.servers[0].pull());
  const projects = (await two.servers[1].tasks()).map(({ project }) => project);
  assert.deepEqual(projects, ['Acme Website', 'Acme Website', 'Acme Website']);
});

test('that a pull failed and could not be told is reported, and the pull says its own reason', async () => {
  const two = await twoServers();
  const pulling = whileSlow(two, () => {
    two.sites[1].refusing = 401;
    two.copies.failure = new Error('the database is away');
    return Promise.resolve();
  });
  const said = await pulling.then(() => 'pulled', String);
  assert.deepEqual(
    [said, two.reporter.reports],
    [
      'HttpStatusError: HTTP 401 for https://acme.example',
      [[new Error('the database is away'), { action: 'keep why the tasks were not pulled' }]],
    ],
  );
});
