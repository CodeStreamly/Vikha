// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses, types and priorities over HTTP: one change posted with why, the lists after it read whole or not at all,
 * and each refusal back as what it is.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkAsked } from '@vikha/domain';
import { makePriority, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import { NoAccessError } from '../../src/application/noAccess.ts';
import { ConflictError } from '../../src/application/ports.ts';
import { EntryChangedError, WorkRefusedError } from '../../src/application/workRefusals.ts';
import { httpWork } from '../../src/infrastructure/httpWork.ts';
import { fakeServer } from '../fixtures.ts';
import { makeKeptLists } from '../workLists.ts';

/** «Testing» removed, its tasks going to «Ideas». */
function makeAsked(): WorkAsked {
  return { action: 'work.remove', list: 'statuses', was: makeWorkStatus(), to: 'ideas' };
}

/** What the change ends with when the server answers this: the lists, or why it was refused. */
function answerTo(status: number, body: unknown): Promise<unknown> {
  return httpWork(fakeServer(status, body).fetchFn)
    .change(makeAsked(), '')
    .catch((error: unknown) => error);
}

void test('the change is posted with why, and the lists after it come back, a type’s statuses chosen or every one', async () => {
  const lumen = makeKeptLists();
  const types = [...lumen.types, makeWorkType({ id: 'edit', name: null, statuses: ['ideas', 'aired'] })];
  const server = fakeServer(200, { work: { ...lumen, types } });
  const kept = await httpWork(server.fetchFn).change(makeAsked(), 'nobody waits');
  assert.deepEqual(kept, { ...lumen, types });
  assert.deepEqual(server.calls, [
    `POST /api/workspace/work ${JSON.stringify({ change: makeAsked(), comment: 'nobody waits' })}`,
  ]);
});

void test('AC5: a refusal at a field carries the field, the server’s reason, its kind and the type that could not do without the status', async () => {
  const body = { error: 'It is the last one', field: 'means', kind: 'last', type: null };
  const [last, stuck] = [await answerTo(422, body), await answerTo(422, { ...body, kind: 'type', type: 'shoot' })];
  assert.ok(last instanceof WorkRefusedError && stuck instanceof WorkRefusedError);
  assert.deepEqual([last.field, last.message, last.kind, last.type], ['means', 'It is the last one', 'last', null]);
  assert.deepEqual([stuck.kind, stuck.type], ['type', 'shoot']);
});

void test('AC1: after a save of a status the company’s own priorities come back with it, and the one a new task gets', async () => {
  const [{ statuses, types }, own] = [makeKeptLists(), makePriority({ note: null })];
  const work = { statuses, types, priorities: [makePriority({ id: 'high', name: null }), own], priority: own.id };
  assert.deepEqual(await answerTo(200, { work }), work);
});

void test('AC5: a removal that would leave tasks without an entry says how many have it and what to do', async () => {
  const told = [1, 3, null].map(async (tasks) => {
    const why = await answerTo(422, { error: 'Tasks have it', field: 'to', kind: 'tasks', tasks });
    return why instanceof WorkRefusedError ? [why.field, why.kind, why.message] : why;
  });
  assert.deepEqual(await Promise.all(told), [
    ['to', 'changed', '1 task has it now, choose where it goes'],
    ['to', 'changed', '3 tasks have it now, choose where they go'],
    ['to', 'changed', 'Tasks have it'],
  ]);
  const last = await answerTo(422, { error: 'It is the last one', field: 'means', kind: 'last', tasks: 3 });
  assert.equal(String(last), 'WorkRefusedError: It is the last one');
});

void test('a change made over another’s is a conflict, one not allowed says so, any other failure its reason', async () => {
  const [stale, shut] = [await answerTo(409, { error: 'changed' }), await answerTo(403, { error: 'not yours' })];
  assert.deepEqual([stale, shut], [new ConflictError('changed'), new NoAccessError('not yours')]);
  assert.deepEqual(String(await answerTo(422, { error: 'No workspace' })), 'Error: No workspace');
  assert.deepEqual(String(await answerTo(500, { work: makeKeptLists() })), 'Error: HTTP 500');
});

/** What the forms read of the refusal this answer is: each part the server said, by its name. */
async function readOf(status: number, said: object): Promise<unknown> {
  const why = await answerTo(status, { error: 'said by the server', ...said });
  assert.ok(why instanceof WorkRefusedError);
  assert.equal(why.message, 'said by the server');
  const { field, kind, n, keys } = why;
  return { field, kind, n, keys };
}

void test('AC5: a refusal over the priorities comes whole: its field and kind, how many tasks, and which', async () => {
  const keys = ['LUM-1', 'LUM-4'];
  const none = { field: null, n: null, keys: null };
  assert.deepEqual(
    [
      await readOf(422, { field: 'name', kind: 'taken' }),
      await readOf(422, { field: 'name' }),
      await readOf(422, { kind: 'last' }),
      await readOf(422, { kind: 'used', n: 3 }),
      await readOf(422, { kind: 'lacks', keys }),
      await readOf(422, { kind: 'lacks', keys: [7], n: '3' }),
    ],
    [
      { ...none, field: 'name', kind: 'taken' },
      { ...none, field: 'name', kind: null },
      { ...none, kind: 'last' },
      { ...none, kind: 'used', n: 3 },
      { ...none, kind: 'lacks', keys },
      { ...none, kind: 'lacks' },
    ],
  );
});

void test('AC6: tasks that changed meanwhile are told by their kind and never as the entry changed', async () => {
  const why = await answerTo(409, { error: 'The tasks changed', kind: 'changed' });
  assert.ok(why instanceof WorkRefusedError);
  assert.deepEqual([why.kind, why.message, 'conflict' in why], ['changed', 'The tasks changed', false]);
});

void test('AC7: one who does not see every project is refused by that kind, in the server’s words', async () => {
  assert.deepEqual(await readOf(403, { kind: 'elsewhere' }), { field: null, kind: 'elsewhere', n: null, keys: null });
});

void test('AC6: an entry changed meanwhile comes back as it is now, and as none when it is gone', async () => {
  const entries = [makeWorkStatus(), makeWorkType(), makePriority(), null];
  const told = await Promise.all(entries.map((now) => answerTo(409, { error: 'changed', conflict: true, now })));
  assert.deepEqual(
    told,
    entries.map((now) => new EntryChangedError('changed', now)),
  );
});

void test('AC6: an entry said to be changed that cannot be read is a conflict with nothing told of it', async () => {
  const told = [{ now: { id: 'cut' } }, {}].map((said) => answerTo(409, { error: 'changed', conflict: true, ...said }));
  assert.deepEqual(await Promise.all(told), [new ConflictError('changed'), new ConflictError('changed')]);
});

/** Lists that are not whole: one of them missing, or an entry that is none of its kind. */
function makeBrokenLists(): object[] {
  const { statuses, types, priorities, priority } = makeKeptLists();
  const [status, type, ranked] = [makeWorkStatus(), makeWorkType(), makePriority()];
  const noStatuses = [
    { name: 'On hold', means: 'waiting' },
    ...[{ name: 7 }, { means: 'asked' }].map((over) => ({ ...status, ...over })),
  ];
  const noTypes = [{ id: 7 }, { level: 'high' }, { statuses: 'all' }, { statuses: [7] }].map((over) => ({
    ...type,
    ...over,
  }));
  const noPriorities = [{ id: 7 }, { color: 'pink' }, { note: 7 }].map((over) => ({ ...ranked, ...over }));
  return [
    { statuses, priorities, priority },
    { types, priorities, priority },
    { statuses, types, priority },
    { statuses, types, priorities },
    ...noStatuses.map((one) => ({ ...makeKeptLists(), statuses: [one] })),
    ...noTypes.map((one) => ({ ...makeKeptLists(), types: [one] })),
    ...noPriorities.map((one) => ({ ...makeKeptLists(), priorities: [one] })),
  ];
}

void test('an answer that does not hold every list whole is no answer', async () => {
  const answers = await Promise.all(makeBrokenLists().map(async (work) => String(await answerTo(200, { work }))));
  const none = 'Error: HTTP 200';
  assert.deepEqual(answers, [
    ...[none, none, none, none],
    ...[none, none, none],
    ...[none, none, none, none],
    ...[none, none, none],
  ]);
});
