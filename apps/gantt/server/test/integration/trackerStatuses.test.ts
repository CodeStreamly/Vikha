// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The site's own list of statuses, over a fake Jira: asked once a pull, kept with the tasks and told to every machine, so
 * the day work began in a status of the site's own words is the same once the task has left it.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import type { TaskSource } from '../../src/application/ports.ts';
import { beganBy } from '../../src/domain/tasks.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { makeChange } from '../factories.ts';
import { FakeJira, makeSiteTask } from '../jiraSite.ts';
import { machine } from '../machines.ts';
import { MemoryTaskCopies } from '../memoryTaskCopies.ts';
import { folder } from '../serving.ts';

/** The site's status «In Development», in progress. */
const DEVELOPMENT = { id: '4', name: 'In Development', statusCategory: { key: 'indeterminate' } };

/** Acme's Jira, whose one task was taken into «In Development» on 3 Dec 2026 and is done since the 17th. */
function makeSite(statuses: readonly unknown[] = [DEVELOPMENT]): FakeJira {
  const jira = new FakeJira();
  const [begun, done] = [
    makeChange({ fromString: 'To Do', to: '4', toString: 'In Development' }),
    makeChange({ fromString: 'In Development', from: '4', to: '3', toString: 'Done' }),
  ];
  const histories = [
    { created: '2026-12-03T09:00:00.000+0200', items: [begun] },
    { created: '2026-12-17T09:00:00.000+0200', items: [done] },
  ];
  const status = { name: 'Done', statusCategory: { key: 'done' } };
  jira.tasks = [{ ...makeSiteTask('ACME-1', { status }), histories }];
  jira.statuses = statuses;
  return jira;
}

/** The day the work of the source's first task began, as its moves tell it. */
async function beganIn(source: Pick<TaskSource, 'tasks'>): Promise<string | null | undefined> {
  const [task] = await source.tasks();
  return task && beganBy(task.beginning, null, null);
}

/** How many times the site was asked for its statuses. */
const asksOf = (jira: FakeJira): number =>
  jira.asked.filter(({ url }) => new URL(url).pathname === '/rest/api/3/status').length;

test('AC2: the site’s statuses are asked once a pull, and tell the day work began with no pull too', async () => {
  const [jira, root] = [makeSite(), folder()];
  const mirror = jira.mirror(root, ['ACME']);
  await mirror.pull();
  assert.deepEqual([asksOf(jira), await beganIn(mirror)], [1, '2026-12-03']);
  await mirror.pull();
  assert.deepEqual([asksOf(jira), await beganIn(new NoCredentials(new JiraCache(root)))], [2, '2026-12-03']);
});

test('AC2: tasks kept before the site’s statuses were read are read as they were', async () => {
  const [jira, root] = [makeSite(), folder()];
  await jira.mirror(root, ['ACME']).pull();
  const cache = new JiraCache(root);
  cache.writeState({ ...cache.state(), statuses: undefined });
  assert.equal(await beganIn(new NoCredentials(cache)), '2026-12-17');
});

test.each([401, 403, 404])(
  'AC2: a site that refuses its statuses with %d is pulled, by those known before',
  async (refusal) => {
    const [jira, root] = [makeSite(), folder()];
    jira.refusingStatuses = refusal;
    const mirror = jira.mirror(root, ['ACME']);
    await mirror.pull();
    assert.deepEqual(
      [await mirror.pullState(), await beganIn(mirror)],
      [{ source: 'Jira', failure: null }, '2026-12-17'],
    );
    jira.refusingStatuses = null;
    await mirror.pull();
    jira.refusingStatuses = refusal;
    await mirror.pull();
    assert.equal(await beganIn(mirror), '2026-12-03');
  },
);

test('AC2: a site that fails to answer its statuses fails the pull, as at any other question', async () => {
  const [jira, root] = [makeSite(), folder()];
  jira.refusingStatuses = 500;
  const mirror = jira.mirror(root, ['ACME']);
  await assert.rejects(mirror.pull(), { name: 'HttpStatusError' });
  assert.deepEqual(await mirror.pullState(), { source: 'Jira', failure: 'silent' });
});

test('AC2: a status the site lists no more is known still, and one listed without a name or a category tells nothing', async () => {
  const [jira, root] = [makeSite(), folder()];
  const mirror = jira.mirror(root, ['ACME']);
  await mirror.pull();
  jira.statuses = [{ id: '5' }, { id: '6', name: 'Asked' }, { id: '7', statusCategory: { key: 'new' } }];
  await mirror.pull();
  assert.deepEqual(new JiraCache(root).state().statuses, {
    '4': { name: 'In Development', category: 'indeterminate' },
  });
});

test('AC2: the statuses of a site read before tell nothing of another', async () => {
  const [jira, root] = [makeSite(), folder()];
  await jira.mirror(root, ['ACME']).pull();
  const other = makeSite([]);
  other.site = 'https://lumen.example';
  const mirror = other.mirror(root, ['ACME']);
  await mirror.pull();
  assert.equal(await beganIn(mirror), '2026-12-17');
});

test('AC2: a machine with no folder of its own knows the statuses another read, and asks the site nothing', async () => {
  const [jira, copies] = [makeSite(), new MemoryTaskCopies()];
  await machine(jira, copies).pull();
  const asked = jira.asked.length;
  assert.deepEqual([await beganIn(machine(jira, copies)), jira.asked.length - asked], ['2026-12-03', 0]);
});

/** The first site pulled by a server whose pull goes on until another server, over the second, has kept its own. */
async function pulledAcross(slow: FakeJira, quick: FakeJira, copies: MemoryTaskCopies): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  slow.answering = promise;
  const pulling = machine(slow, copies).pull();
  await vi.waitUntil(() => slow.asked.length > 0);
  await machine(quick, copies).pull();
  resolve(undefined);
  await pulling;
}

/** Which of two servers, each kept from ending its pull alone, was refused the statuses: the one that ends last or first. */
const REFUSED = [
  ['last', 403, null],
  ['first', null, 403],
] as const;

test.each(REFUSED)(
  'AC2: of two pulls joined, the one that ended %s told no statuses, and they are known',
  async (_name, slow, quick) => {
    const [jira, other, copies] = [makeSite(), makeSite(), new MemoryTaskCopies()];
    [jira.refusingStatuses, other.refusingStatuses] = [slow, quick];
    await pulledAcross(jira, other, copies);
    assert.equal(await beganIn(machine(jira, copies)), '2026-12-03');
  },
);
