// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The priority and the labels of a task kept in Vikha over HTTP and to an agent (#492): kept and told, by whom, in the
 * spelling in use where the person sees it, and each refusal.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { CALLED } from '../agent.ts';
import { callWith, readCall } from '../authorizing.ts';
import type { DanasClient } from '../grantPeople.ts';
import { makeTaskAdding, makeTaskChanging, PLAN_ALONE, TASKS_ALONE } from '../ownTasks.ts';
import { HARBOR, opened, saved, sent, tasking } from '../tasking.ts';
import { type Access, ROLE_TEMPLATES } from '../setAreas.ts';

/** Whom the server knows Dana as, and the minute it is there. */
const SAID = { by: 'dev-1', at: '2026-12-03T20:15' };

/** One who only sees the tasks and the plan. */
const SEES: Access = {
  projects: 'all',
  areas: { ...ROLE_TEMPLATES.member.areas, chart: 'view', tasks: 'view' },
};

/** The tasks an agent reads. */
const READ = z.object({ plan: z.object({ items: z.array(z.record(z.string(), z.unknown())) }) });

/** The one task of this key as Dana's agent reads it. */
async function readBy({ fetch }: DanasClient, task: string): Promise<Record<string, unknown> | undefined> {
  const [, answered] = await readCall(await fetch(callWith('secret-2', 'read_plan', { task })));
  const [said] = z.object({ result: CALLED }).parse(answered).result.content;
  return READ.parse(JSON.parse(said?.text ?? '')).plan.items.find(({ key }) => key === task);
}

test('AC1: a priority is kept, on the plan opened next and in the history; one nobody chose is the usual one', async () => {
  const dana = await tasking();
  const { key, priority } = await saved(dana, '', makeTaskAdding());
  const changed = await saved(dana, `/${key}`, makeTaskChanging({ priority: 'normal' }, { priority: 'high' }, 'first'));
  const line = { field: 'priority', from: 'normal', to: 'high', ...SAID, comment: 'first' };
  assert.deepEqual([priority, changed['priority'], changed['history']], ['normal', 'high', [line]]);
  assert.deepEqual(await opened(dana, key), changed);
});

test('AC2: labels are kept in the spelling in use, with one line for both whole lists', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding({ labels: ['Client feedback'] }));
  const { key, labels } = await saved(dana, '', makeTaskAdding({ labels: ['Launch'] }));
  const to = ['Launch', ' client  FEEDBACK '];
  const changed = await saved(dana, `/${key}`, makeTaskChanging({ labels: ['Launch'] }, { labels: to }));
  const kept = ['Launch', 'Client feedback'];
  const line = { field: 'labels', from: ['Launch'], to: kept, ...SAID, comment: null };
  assert.deepEqual([labels, changed['labels'], changed['history']], [['Launch'], kept, [line]]);
});

test('AC2: a label that stands only on tasks closed to the person stays as they typed it, and nothing says why', async () => {
  const dana = await tasking();
  await saved(dana, '', makeTaskAdding({ project: 'pier', labels: ['Launch'] }));
  await dana.setDana(HARBOR);
  const alone = await saved(dana, '', makeTaskAdding({ labels: ['LAUNCH'] }));
  assert.deepEqual(alone['labels'], ['LAUNCH']);
});

test.each<[string, object, string, string, string]>([
  ['a label too long', { labels: ['x'.repeat(41)] }, 'labels', 'long', 'A label is at most 40 characters long'],
  [
    'a priority on a milestone',
    { kind: 'epic', priority: 'normal' },
    'priority',
    'level',
    'A milestone and a sub-task have no priority',
  ],
  [
    'labels on a milestone',
    { kind: 'epic', labels: ['Launch'] },
    'labels',
    'level',
    'A milestone and a sub-task have no labels',
  ],
])(
  'AC6: %s is answered 422 with its field and its kind, and nothing is kept',
  async (_name, over, field, kind, error) => {
    const dana = await tasking();
    assert.deepEqual(await sent(dana, '', makeTaskAdding(over)), [422, { error, field, kind }]);
    assert.equal(await opened(dana, 'HARB-1'), undefined);
  },
);

test('#808 AC3: a priority the workspace has none of is told as gone, and nothing is kept', async () => {
  const dana = await tasking();
  const [status, answer] = await sent(dana, '', makeTaskAdding({ priority: 'urgent' }));
  assert.equal(status, 422);
  assert.partialDeepStrictEqual(answer, { field: 'priority', kind: 'gone' });
  assert.equal(await opened(dana, 'HARB-1'), undefined);
});

test.each<[string, object, object, object]>([
  ['a priority', { priority: 'normal' }, { priority: 'high' }, { priority: 'low' }],
  ['labels', { labels: null }, { labels: ['Launch'] }, { labels: ['Site'] }],
])('AC6: %s set over what a colleague set is answered 409 with the task as it is', async (_name, was, first, then) => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  const now = await saved(dana, `/${key}`, makeTaskChanging(was, first));
  const [status, answer] = await sent(dana, `/${key}`, makeTaskChanging(was, then));
  assert.equal(status, 409);
  assert.partialDeepStrictEqual(answer, { kind: 'changed', task: now });
});

test('AC7: both are set by who may change tasks, and by nobody who may only change the plan or see', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding());
  const answers: unknown[] = [];
  for (const access of [TASKS_ALONE, PLAN_ALONE, SEES]) {
    await dana.setDana({ role: 'member', access });
    const [rank] = await sent(dana, `/${key}`, makeTaskChanging({ priority: 'normal' }, { priority: 'high' }));
    const [mark] = await sent(dana, `/${key}`, makeTaskChanging({ labels: null }, { labels: ['Launch'] }));
    answers.push([rank, mark]);
  }
  assert.deepEqual(answers, [
    [200, 200],
    [403, 403],
    [403, 403],
  ]);
});

test('AC5: an agent reads both of a task kept in Vikha, and no priority of a tracker’s', async () => {
  const dana = await tasking();
  const { key } = await saved(dana, '', makeTaskAdding({ priority: 'low', labels: ['Launch'] }));
  const [own, theirs] = [await readBy(dana, key), await readBy(dana, 'AC-2')];
  assert.deepEqual([own?.['priority'], own?.['labels']], ['low', ['Launch']]);
  assert.deepEqual([theirs?.['key'], 'priority' in (theirs ?? {})], ['AC-2', false]);
});
