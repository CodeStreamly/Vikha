// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The statuses and types over HTTP: one change posted with why, the lists after it read whole or not at all, and each
 * refusal back as what it is.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkAsked } from '@vikha/domain';
import { makeLumenWork, makeWorkStatus, makeWorkType } from '@vikha/domain/testing';
import { NoAccessError } from '../../src/application/noAccess.ts';
import { ConflictError } from '../../src/application/ports.ts';
import { WorkRefusedError } from '../../src/application/work.ts';
import { httpWork } from '../../src/infrastructure/httpWork.ts';
import { fakeServer } from '../fixtures.ts';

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
  const lumen = makeLumenWork();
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

void test('AC5: a removal that would leave tasks without an entry says how many have it and what to do', async () => {
  const told = [1, 3, null].map(async (tasks) => {
    const why = await answerTo(422, { error: 'Tasks have it', field: 'to', kind: 'tasks', tasks });
    return why instanceof WorkRefusedError ? [why.field, why.message] : why;
  });
  assert.deepEqual(await Promise.all(told), [
    ['to', '1 task has it now, choose where it goes'],
    ['to', '3 tasks have it now, choose where they go'],
    ['to', 'Tasks have it'],
  ]);
  const last = await answerTo(422, { error: 'It is the last one', field: 'means', kind: 'last', tasks: 3 });
  assert.equal(String(last), 'WorkRefusedError: It is the last one');
});

void test('a change made over another’s is a conflict, one not allowed says so, any other failure its reason', async () => {
  const [stale, shut] = [await answerTo(409, { error: 'changed' }), await answerTo(403, { error: 'not yours' })];
  assert.deepEqual([stale, shut], [new ConflictError('changed'), new NoAccessError('not yours')]);
  assert.deepEqual(String(await answerTo(422, { error: 'No workspace' })), 'Error: No workspace');
  assert.deepEqual(String(await answerTo(500, { work: makeLumenWork() })), 'Error: HTTP 500');
});

void test('an answer that does not hold both lists whole is no answer', async () => {
  const lumen = makeLumenWork();
  const broken = [
    { statuses: lumen.statuses },
    { types: lumen.types },
    ...[
      { name: 'On hold', means: 'waiting' },
      { ...makeWorkStatus(), name: 7 },
      { ...makeWorkStatus(), means: 'asked' },
    ].map((status) => ({ ...lumen, statuses: [status] })),
    ...[
      { ...makeWorkType(), id: 7 },
      { ...makeWorkType(), level: 'high' },
      { ...makeWorkType(), statuses: 'all' },
      { ...makeWorkType(), statuses: [7] },
    ].map((type) => ({ ...lumen, types: [type] })),
  ];
  const answers = await Promise.all(broken.map(async (work) => String(await answerTo(200, { work }))));
  assert.deepEqual(
    answers,
    Array.from({ length: 9 }, () => 'Error: HTTP 200'),
  );
});
