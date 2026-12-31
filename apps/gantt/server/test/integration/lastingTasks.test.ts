// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of a tracker outlive the machine they were pulled on (#235): a machine with no folder has every task, one
 * whose folder is behind takes what it lacks, and a folder from before the copy is put in.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials, NothingChosen } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { LastingTasks, type Lasting } from '../../src/infrastructure/atlassian/lasting.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { trackerSources } from '../../src/infrastructure/atlassian/sources.ts';
import { FolderLine } from '../../src/infrastructure/folderLine.ts';
import { StoppedMoment } from '../access.ts';
import { FakeJira, leaveFromBefore, makeSiteTask } from '../jiraSite.ts';
import { machine, titles } from '../machines.ts';
import { ACME_READ, MemoryTaskCopies } from '../memoryTaskCopies.ts';
import { folder, KeptReports } from '../serving.ts';

/** What makes the tasks of a workspace last on a machine that has no account of its tracker. */
function makeLasting(copies: MemoryTaskCopies): Lasting {
  return { copies, line: new FolderLine(new StoppedMoment()), reporter: new KeptReports(), readFor: ACME_READ };
}

test('a machine with no folder of its own has every task pulled on another, and when they were', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  await machine(jira, copies).pull();
  const asked = jira.asked.length;
  const fresh = machine(jira, copies);
  assert.deepEqual(
    [await fresh.pulledAt(), await fresh.pullState(), await titles(fresh), jira.asked.length - asked],
    ['2026-12-03T19:40', { source: 'Jira', failure: null }, ['ACME-1 ACME-1', 'LUM-1 LUM-1'], 0],
  );
});

test('a machine that is behind takes only what came after its last pull, and forgets what went', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  const [first, second] = [machine(jira, copies), machine(jira, copies)];
  await first.pull();
  await second.tasks();
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('ACME-2')];
  await first.pull();
  second.doubt();
  assert.deepEqual(await titles(second), ['ACME-1 Shop window', 'ACME-2 ACME-2']);
  assert.deepEqual(copies.calls, ['keep ACME-1 LUM-1', 'after 0', 'keep ACME-1 ACME-2', 'after 1']);
});

test('a machine that is level with the last pull reads its own folder alone', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  const source = machine(jira, copies);
  await source.pull();
  await source.tasks();
  await source.pulledAt();
  assert.deepEqual(copies.calls, ['keep ACME-1 LUM-1']);
});

test('a pull fetches what changed since the last pull of any machine, not of its own', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  await machine(jira, copies).pull();
  jira.tasks = [makeSiteTask('ACME-1', {}, 'b'), makeSiteTask('LUM-1')];
  const asked = jira.asked.length;
  await machine(jira, copies).pull();
  assert.deepEqual([jira.fetched(asked), copies.held.get('LUM-1')?.pull], [['ACME-1'], 1]);
});

test('of two pulls at once that found the same one is kept, and the machine of the other takes it with nothing to report', async () => {
  const [jira, copies, reporter] = [new FakeJira(), new MemoryTaskCopies(), new KeptReports()];
  const [first, second] = [machine(jira, copies, { reporter }), machine(jira, copies, { reporter })];
  await Promise.all([first.pull(), second.pull()]);
  second.doubt();
  jira.tasks = [];
  assert.deepEqual(
    [await titles(first), await titles(second)],
    [
      ['ACME-1 ACME-1', 'LUM-1 LUM-1'],
      ['ACME-1 ACME-1', 'LUM-1 LUM-1'],
    ],
  );
  assert.deepEqual([copies.calls, reporter.reports], [['keep ACME-1 LUM-1', 'keep ACME-1 LUM-1', 'after 0'], []]);
});

test('a folder pulled before there was a copy is put in whole, and pulled no more than before', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  await jira.mirror(root, ['ACME', 'LUM']).pull();
  const source = machine(jira, copies, { root });
  assert.deepEqual([await titles(source), copies.calls], [['ACME-1 ACME-1', 'LUM-1 LUM-1'], ['keep ACME-1 LUM-1']]);
  assert.deepEqual(await titles(machine(jira, copies)), ['ACME-1 ACME-1', 'LUM-1 LUM-1']);
});

test('a folder from before the copy that tells no time is put in though every pull since failed, and tells none', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  leaveFromBefore(root, ['ACME-1']);
  new JiraCache(root).save({ key: 'ACME-1', fields: { summary: 'Shop window' } });
  jira.refusing = 401;
  await assert.rejects(machine(jira, copies).pull());
  const put = await titles(machine(jira, copies, { root }));
  const fresh = machine(jira, copies);
  assert.deepEqual([put, await titles(fresh)], [['ACME-1 Shop window'], ['ACME-1 Shop window']]);
  assert.deepEqual([copies.pull, await fresh.pulledAt()], [1, '']);
});

test('of two folders from before the copy put in at once one is kept, and the machine of the other takes it', async () => {
  const [jira, copies, later, earlier] = [new FakeJira(), new MemoryTaskCopies(), folder(), folder()];
  await jira.mirror(earlier, ['ACME', 'LUM']).pull();
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b')];
  await jira.mirror(later, ['ACME', 'LUM']).pull();
  const machines = [machine(jira, copies, { root: later }), machine(jira, copies, { root: earlier })];
  const read = await Promise.all(machines.map((one) => titles(one)));
  assert.deepEqual([read, copies.pull], [[['ACME-1 Shop window'], ['ACME-1 Shop window']], 1]);
});

test('a folder a release from before the copy pulled into is taken whole from the copy, then pulled again', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  await machine(jira, copies, { root }).pull();
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  await jira.mirror(root, ['ACME', 'LUM']).pull();
  const source = machine(jira, copies, { root });
  const taken = await titles(source);
  await source.pull();
  assert.deepEqual(
    [taken, await titles(machine(jira, copies))],
    [
      ['ACME-1 ACME-1', 'LUM-1 LUM-1'],
      ['ACME-1 Shop window', 'LUM-1 LUM-1'],
    ],
  );
});

test('a copy brought back from an earlier day replaces a folder that stands further', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  const source = machine(jira, copies, { root });
  await source.pull();
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b')];
  await source.pull();
  const earlier = new MemoryTaskCopies();
  await machine(new FakeJira(), earlier).pull();
  assert.deepEqual(
    [await titles(machine(jira, earlier, { root })), earlier.calls],
    [
      ['ACME-1 ACME-1', 'LUM-1 LUM-1'],
      ['keep ACME-1 LUM-1', 'after 0'],
    ],
  );
});

test('why a pull failed is told on every machine, and the tasks stay as they were', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  const source = machine(jira, copies);
  await source.pull();
  jira.refusing = 401;
  await assert.rejects(source.pull());
  const other = machine(jira, copies);
  assert.deepEqual(
    [await other.pullState(), await titles(other)],
    [{ source: 'Jira', failure: 'signIn' }, ['ACME-1 ACME-1', 'LUM-1 LUM-1']],
  );
});

test('a pull that leaves the state of the one before is no new pull, and the folder still stands level', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  const source = machine(jira, copies);
  await source.pull();
  await source.pull();
  await source.pull();
  await source.tasks();
  const level = 'as before at 2026-12-03T19:40';
  assert.deepEqual([copies.calls, copies.pull], [['keep ACME-1 LUM-1', level, level], 1]);
});

test('a workspace whose account was taken away still has what was pulled, on a machine with no folder too', async () => {
  const copies = new MemoryTaskCopies();
  await machine(new FakeJira(), copies).pull();
  const own = { cache: new JiraCache(folder()), page: '', shape: USUAL_SHAPE };
  const places = { ...own, lasting: makeLasting(copies), connected: ACME_READ };
  const [source, priorities] = trackerSources(null, places, 'UTC');
  assert.deepEqual([await titles(source), priorities], [['ACME-1 ACME-1', 'LUM-1 LUM-1'], null]);
});

test('with no account nothing is kept, the folder is served and a pull says what is missing', async () => {
  const [copies, cache] = [new MemoryTaskCopies(), new JiraCache(folder())];
  const source = new LastingTasks(new NoCredentials(cache), { ...makeLasting(copies), folder: cache });
  await assert.rejects(source.pull(), /^Error: No tracker account/u);
  assert.deepEqual([await source.tasks(), await source.pulledAt(), copies.calls], [[], '', []]);
});

test('with no project chosen a pull brings nothing, and tells nothing of itself', async () => {
  const [copies, cache] = [new MemoryTaskCopies(), new JiraCache(folder())];
  await new LastingTasks(new NothingChosen(cache), { ...makeLasting(copies), folder: cache }).pull();
  assert.deepEqual(copies.calls, []);
});

test('while a pull is being kept the tasks are read as it left them, and no change told of takes the one before back', async () => {
  const [jira, copies, kept] = [new FakeJira(), new MemoryTaskCopies(), Promise.withResolvers<undefined>()];
  const source = machine(jira, copies);
  await source.pull();
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b')];
  copies.keeping = kept.promise;
  const pulling = source.pull();
  await vi.waitUntil(() => copies.calls.length === 2);
  source.doubt();
  const during = await titles(source);
  kept.resolve(undefined);
  await pulling;
  assert.deepEqual([during, await titles(source)], [['ACME-1 Shop window'], ['ACME-1 Shop window']]);
  assert.deepEqual(copies.calls, ['keep ACME-1 LUM-1', 'keep ACME-1']);
});

test('a copy that does not answer fails the read and the pull, and the next pull keeps everything', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  const source = machine(jira, copies);
  await source.pull();
  copies.failure = new Error('the database is away');
  source.doubt();
  await assert.rejects(source.tasks(), /^Error: the database is away$/u);
  await assert.rejects(source.pull(), /^Error: the database is away$/u);
  copies.failure = null;
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b')];
  await source.pull();
  assert.deepEqual(await titles(machine(jira, copies)), ['ACME-1 Shop window']);
});
