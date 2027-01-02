// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The links between tasks over HTTP: each act as it is posted, the link and the tasks it changed read back, alone and
 * beside a saved task, and each refusal back as GanttApp reads it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoAccessError } from '../../src/application/noAccess.ts';
import { LinkRefusedError, LostAnswerError } from '../../src/application/taskRefusals.ts';
import { httpOwnTasks } from '../../src/infrastructure/httpOwnTasks.ts';
import { fakeServer } from '../fixtures.ts';
import { makeOwnTask } from '../ownTasks.ts';
import { makeLink } from '../taskLinks.ts';

/** What a save with no answer is said with. */
const NO_ANSWER = 'no answer from the server, so it is not known whether it was kept';

/** «Checkout begins after the end of Refunds». */
const WAITS = { kind: 'startAfterEnd', from: 'AC-1', to: 'AC-4' };

/** Both tasks of the link, as the server has them after it. */
const MOVED = [makeOwnTask(), makeOwnTask({ key: 'AC-4', title: 'Refunds' })];

/** The store over a server that answers this to every request, and what it was asked. */
function openStore(status: number, body: unknown) {
  const { calls, fetchFn } = fakeServer(status, body);
  return { calls, store: httpOwnTasks(fetchFn, () => 'id-1') };
}

/** Why a link was not made, when the server answers this. */
const refusalOf = (status: number, body: unknown): Promise<unknown> =>
  openStore(status, body)
    .store.addLink({ link: WAITS, comment: null })
    .catch((error: unknown) => error);

/** Why a task was not saved with its links, when the server answers this. */
const formRefusalOf = (status: number, body: unknown): Promise<unknown> =>
  openStore(status, body)
    .store.change('AC-1', { was: {}, task: {}, comment: null, links: { add: [WAITS], remove: [] } })
    .catch((error: unknown) => error);

void test('a link is posted with its kind, its two tasks and why, and comes back with both tasks', async () => {
  const { calls, store } = openStore(200, { link: makeLink(), moved: MOVED });
  const saved = await store.addLink({ link: WAITS, comment: 'agreed' });
  assert.deepEqual(calls, [`POST /api/task-links ${JSON.stringify({ link: WAITS, comment: 'agreed' })}`]);
  assert.deepEqual(saved, { link: makeLink(), moved: MOVED });
});

void test('a link is taken away and put back at the address of its own, its id there as text', async () => {
  const { calls, store } = openStore(200, { link: makeLink(), moved: MOVED });
  await store.changeLink('link-1', { action: 'link.remove', comment: 'not needed' });
  await store.changeLink('a/b', { action: 'link.restore', comment: null });
  assert.deepEqual(calls, [
    `POST /api/task-links/link-1 ${JSON.stringify({ action: 'link.remove', comment: 'not needed' })}`,
    `POST /api/task-links/a%2Fb ${JSON.stringify({ action: 'link.restore', comment: null })}`,
  ]);
});

void test('a saved task comes back with what became of its links, and alone when nothing did', async () => {
  const linked = { made: [makeLink()], removed: ['link-0'], moved: MOVED.slice(1) };
  const asked = { was: {}, task: {}, comment: null, links: { add: [WAITS], remove: ['link-0'] } };
  const { calls, store } = openStore(200, { task: makeOwnTask(), linked });
  assert.deepEqual(await store.change('AC-1', asked), { ...makeOwnTask(), linked });
  assert.deepEqual(calls, [`POST /api/tasks/AC-1 ${JSON.stringify(asked)}`]);
  const plain = await openStore(200, { task: makeOwnTask() }).store.change('AC-1', asked);
  assert.deepEqual(plain, makeOwnTask());
});

/** A link as GanttApp puts it in its plan, and one end of it closed to the reader. */
const CLOSED = makeLink({ id: null, to: null, by: null, at: null, closed: true, open: true });

void test('a link one end of which is closed to the reader is taken with what is not said of it', async () => {
  const { store } = openStore(200, { link: CLOSED, moved: MOVED.slice(0, 1) });
  assert.deepEqual((await store.addLink({ link: WAITS, comment: null })).link, CLOSED);
});

void test('an answer that holds no link whole, or not the tasks it changed, does not say whether it was kept', async () => {
  const { kind: _kind, ...kindless } = makeLink();
  const { from: _from, ...endless } = makeLink();
  const { history: _history, ...storyless } = makeOwnTask();
  const bodies = [
    {},
    { link: kindless, moved: MOVED },
    { link: endless, moved: MOVED },
    { link: makeLink() },
    { link: makeLink(), moved: [storyless] },
  ];
  const answers = await Promise.all(bodies.map((body) => refusalOf(200, body)));
  assert.deepEqual(answers.map(String), Array<string>(bodies.length).fill(`LostAnswerError: ${NO_ANSWER}`));
});

void test('a saved task with its links told by halves does not say whether it was kept', async () => {
  const whole = { made: [makeLink()], removed: ['link-0'], moved: MOVED };
  const halves = [null, { ...whole, made: [{}] }, { ...whole, removed: [7] }, { ...whole, moved: undefined }];
  const answers = await Promise.all(halves.map((linked) => formRefusalOf(200, { task: makeOwnTask(), linked })));
  assert.deepEqual(answers.map(String), Array<string>(halves.length).fill(`LostAnswerError: ${NO_ANSWER}`));
});

/** What every refusal of a link holds besides what the server says of it. */
const BARE = { name: 'LinkRefusedError', back: null };

/** Each refusal of a link alone, as the server says it, and what GanttApp is told besides its kind. */
const REFUSED: readonly [number, string, object][] = [
  [404, 'gone', {}],
  [403, 'forbidden', {}],
  [422, 'tracker', {}],
  [422, 'self', {}],
  [422, 'own', {}],
  [409, 'twice', { link: makeLink() }],
  [422, 'circle', { keys: ['AC-1', null, 'AC-4'] }],
];

for (const [status, kind, told] of REFUSED) {
  void test(`a link refused as «${kind}» is told as GanttApp reads it, with nothing that was not said`, async () => {
    const why = await refusalOf(status, { error: 'Not made', kind, ...told });
    assert.ok(why instanceof LinkRefusedError);
    assert.deepEqual([why.message, Object.assign({}, why)], ['Not made', { ...BARE, kind, ...told }]);
  });
}

void test('a link refused in the save of a form says which of them it is, by its place or by its id', async () => {
  const body = { error: 'Not made', kind: 'self', field: 'links' };
  const [placed, named] = [
    await formRefusalOf(422, { ...body, of: 0 }),
    await formRefusalOf(404, { ...body, of: 'l' }),
  ];
  assert.ok(placed instanceof LinkRefusedError && named instanceof LinkRefusedError);
  assert.deepEqual([placed.field, placed.of, named.field, named.of], ['links', 0, 'links', 'l']);
});

void test('what a refusal says wrongly is left out, and one of no kind of a link’s is what the server says it is', async () => {
  const told = { link: {}, keys: [7], field: 'links', of: null };
  const why = await refusalOf(422, { error: 'Not made', kind: 'circle', ...told });
  assert.deepEqual({ ...Object(why) }, { ...BARE, kind: 'circle', field: 'links' });
  assert.deepEqual(await refusalOf(403, { error: 'Not yours' }), new NoAccessError('Not yours'));
  const failed = await refusalOf(500, { error: 'It failed', kind: 'gone' });
  assert.ok(failed instanceof LostAnswerError);
});
