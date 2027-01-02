// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks kept in Vikha over HTTP: each request as it is posted, the task as kept read back, and each refusal back as
 * what it is.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { USUAL_WORK } from '@vikha/domain';
import { NoAccessError } from '../../src/application/noAccess.ts';
import { ConflictError, ServerFailureError } from '../../src/application/ports.ts';
import { LostAnswerError, TaskChangedError, TaskRefusedError } from '../../src/application/taskRefusals.ts';
import { httpOwnTasks } from '../../src/infrastructure/httpOwnTasks.ts';
import type { Fetch } from '../../src/infrastructure/serverAnswer.ts';
import { openDesignSystem } from '../designSystem.ts';
import { fakeServer } from '../fixtures.ts';
import { makeOwnTask, makeTaskAsked } from '../ownTasks.ts';
import { ShopPage } from '../shopPage.ts';

/** What a save with no answer is said with. */
const NO_ANSWER = 'no answer from the server, so it is not known whether it was kept';

const design = await openDesignSystem();

/** The shop open over a server that answers this to every request. */
function openShop(status: number, body: unknown): { readonly page: ShopPage; readonly calls: readonly string[] } {
  const { calls, fetchFn } = fakeServer(status, body);
  const store = httpOwnTasks(fetchFn, () => 'id-1');
  return { calls, page: new ShopPage(design, { items: [makeOwnTask()], work: USUAL_WORK, store: () => store }) };
}

/** Why the server did not take a new due day, when it answers this. */
function refusalOf(status: number, body: unknown): Promise<unknown> {
  return openShop(status, body)
    .page.edit('AC-1', { due: '2026-12-11' })
    .catch((error: unknown) => error);
}

void test('AC1: a task made in the form is posted, and stands on the page under the server’s key', async () => {
  const { page, calls } = openShop(200, { task: makeOwnTask({ key: 'SH-7', title: 'Pay' }) });
  await page.make({ project: 'shop' }, { title: 'Pay' });
  const task = makeTaskAsked({ title: 'Pay' });
  assert.deepEqual(calls, [`POST /api/tasks ${JSON.stringify({ task, comment: null, id: 'id-1' })}`]);
  assert.equal(page.task('SH-7').title, 'Pay');
});

void test('AC3 AC4: a change and an answer in a conversation are posted to the task’s own address', async () => {
  const task = makeOwnTask({ comments: [{ id: 'c-1', at: '2026-12-03T14:05', by: 'dev-1', text: 'Paid?' }] });
  const { page, calls } = openShop(200, { task });
  await page.edit('AC-1', { due: '2026-12-11', why: 'agreed' });
  await page.say('AC-1', 'Yes', 'c-1');
  const change = { was: { due: null }, task: { due: '2026-12-11' }, comment: 'agreed' };
  assert.deepEqual(calls, [
    `POST /api/tasks/AC-1 ${JSON.stringify(change)}`,
    `POST /api/tasks/AC-1/comments ${JSON.stringify({ text: 'Yes', to: 'c-1' })}`,
  ]);
});

void test('a key goes into the address as text', async () => {
  const { calls, fetchFn } = fakeServer(200, { task: makeOwnTask() });
  await httpOwnTasks(fetchFn, () => 'id-1').change('a/b', { was: {}, task: {}, comment: null });
  await httpOwnTasks(fetchFn, () => 'id-1').comment('a/b', { text: 'Yes' });
  assert.deepEqual(
    calls.map((call) => call.split(' ')[1]),
    ['/api/tasks/a%2Fb', '/api/tasks/a%2Fb/comments'],
  );
});

void test('AC6: a refusal at a field carries the field, what is wrong with it and the server’s reason', async () => {
  const why = await refusalOf(422, { error: 'It is no longer here', field: 'assignee', kind: 'gone' });
  assert.ok(why instanceof TaskRefusedError);
  assert.deepEqual([why.name, why.field, why.kind], ['TaskRefusedError', 'assignee', 'gone']);
  assert.equal(why.message, 'It is no longer here');
});

void test('AC6: a task changed meanwhile is a conflict that carries the task as it is', async () => {
  const task = makeOwnTask({ title: 'Paying' });
  const why = await refusalOf(409, { error: 'This task changed', kind: 'changed', task });
  assert.ok(why instanceof TaskChangedError && why instanceof ConflictError);
  assert.deepEqual([why.message, why.task], ['This task changed', task]);
});

void test('AC6: any other refusal is what the server says it is', async () => {
  assert.deepEqual(await refusalOf(409, { error: 'It changed' }), new ConflictError('It changed'));
  assert.deepEqual(await refusalOf(403, { error: 'Not yours', task: makeOwnTask() }), new NoAccessError('Not yours'));
  assert.deepEqual(await refusalOf(404, { error: 'Not found' }), new Error('Not found', { cause: undefined }));
  assert.deepEqual(
    await refusalOf(422, { error: 'Not in the plan' }),
    new Error('Not in the plan', { cause: undefined }),
  );
  assert.deepEqual(await refusalOf(422, { error: 'No', field: 'due' }), new Error('No', { cause: undefined }));
});

void test('AC6: an answer that holds no task whole, or a failure of the server, does not say whether it was kept', async () => {
  const { key: _key, ...keyless } = makeOwnTask();
  const { history: _history, ...storyless } = makeOwnTask();
  const bodies = [{}, { task: null }, { task: keyless }, { task: storyless }];
  const answers = await Promise.all(bodies.map((body) => refusalOf(200, body)));
  assert.deepEqual([...new Set(answers.map(String))], [`LostAnswerError: ${NO_ANSWER}`]);
  const failed = await refusalOf(500, { error: 'It failed', task: makeOwnTask(), field: 'due', kind: 'gone' });
  assert.ok(failed instanceof LostAnswerError);
  assert.equal(failed.message, 'It failed');
});

void test('AC6: an answer that cannot be read carries why, and does not say whether the task was kept', async () => {
  const cut = new SyntaxError('Unexpected end of JSON input');
  const store = httpOwnTasks(
    async () => ({ ok: true, status: 200, json: () => Promise.reject(cut) }),
    () => 'id-1',
  );
  const why = await store.comment('AC-1', { text: 'Yes' }).catch((error: unknown) => error);
  assert.deepEqual(why, new LostAnswerError(NO_ANSWER, { cause: cut }));
});

void test('AC6: a request that never answers is given up after half a minute, as one whose fate is not known', async (t) => {
  const limits: number[] = [];
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    limits.push(ms);
    return AbortSignal.abort(new Error('timed out'));
  });
  const never: Fetch<'POST'> = (_path, { signal }) =>
    signal?.aborted === true ? Promise.reject(new Error('timed out')) : Promise.reject(new Error('no limit'));
  const store = httpOwnTasks(never, () => 'id-1');
  const why = await store.comment('AC-1', { text: 'Yes' }).catch((error: unknown) => error);
  assert.deepEqual(why, new LostAnswerError(NO_ANSWER, { cause: new Error('timed out') }));
  assert.deepEqual(limits, [30_000]);
});

void test('#769: a database that is away is a refusal with its kind, never an answer lost: nothing was kept', async () => {
  const away = await refusalOf(503, { error: 'Not reached', code: 'req-8', reason: 'database-away' });
  assert.deepEqual(away, new ServerFailureError('Not reached', 'req-8', 'database-away'));
  assert.ok((await refusalOf(503, { error: 'Busy', code: 'req-8', reason: 'busy' })) instanceof LostAnswerError);
});

void test('a failure of the server carries the code of its request, and one with none has no code', async () => {
  const coded = await refusalOf(500, { error: 'It failed', code: 'req-7' });
  assert.ok(coded instanceof LostAnswerError);
  assert.deepEqual([coded.message, coded.code], ['It failed', 'req-7']);
  assert.ok(coded.cause instanceof ServerFailureError);
  const bare = await refusalOf(502, null);
  assert.ok(bare instanceof LostAnswerError);
  assert.deepEqual([bare.code, bare.cause], [null, new Error('HTTP 502', { cause: undefined })]);
});

void test('a task pressed again after the server could not say whether it was kept is asked for under the same id', async () => {
  const kept = {
    ok: true,
    status: 200,
    json: () => Promise.resolve({ task: makeOwnTask({ key: 'SH-7', title: 'Pay' }) }),
  };
  const lost = { ok: false, status: 500, json: () => Promise.resolve({ error: NO_ANSWER, code: 'req-9' }) };
  const [answers, sent, ids] = [[lost, kept], new Array<unknown>(), ['id-1', 'id-2']];
  const fetchFn: Fetch<'POST'> = (_path, { body = '' }) => {
    sent.push(Reflect.get(Object(JSON.parse(body)), 'id'));
    return Promise.resolve(answers.shift() ?? kept);
  };
  const store = httpOwnTasks(fetchFn, () => ids.shift() ?? 'id-3');
  const page = new ShopPage(design, { items: [], work: USUAL_WORK, store: () => store });
  await assert.rejects(page.make({ project: 'shop' }, { title: 'Pay' }), LostAnswerError);
  await page.make({ project: 'shop' }, { title: 'Pay' });
  assert.deepEqual([sent, page.task('SH-7').title], [['id-1', 'id-1'], 'Pay']);
});
