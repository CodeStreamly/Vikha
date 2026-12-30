// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * All of the copy's data over HTTP (#260): when it was last saved, the file with what is told beside it, and that the
 * person has it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { httpBackup } from '../../src/infrastructure/httpBackup.ts';
import { streamOf, TOLD } from '../backingUp.ts';
import { outcomesOf } from '../calls.ts';

/** The server that answers every request so, and what it was asked. */
function answering(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
  const calls: string[] = [];
  const sent = body instanceof ReadableStream || body === null ? body : JSON.stringify(body);
  const source = httpBackup((input, { method, body: asked }) => {
    calls.push(`${method} ${input}${asked === undefined ? '' : ` ${asked}`}`);
    return Promise.resolve(new Response(sent, init));
  });
  return { calls, source };
}

/** The file of the tests with this told in its header. */
const filed = (told: unknown): ReturnType<typeof answering> =>
  answering(streamOf(), { headers: { 'X-Vikha-Backup': JSON.stringify(told) } });

void test('GET /api/backup says when the data was last saved, null in it before the first time', async () => {
  const { calls, source } = answering({ backup: { at: '2026-12-29T21:05:00Z' } });
  assert.deepEqual(
    [await source.last(), await answering({ backup: { at: null } }).source.last(), calls],
    [{ at: '2026-12-29T21:05:00Z' }, { at: null }, ['GET /api/backup']],
  );
});

void test('one who may not save the data is told nothing, and a refusal or another answer is an error', async () => {
  assert.equal(await answering({ backup: null }).source.last(), null);
  const answers = [answering({ error: 'the server is away' }, { status: 503 }), answering({})];
  assert.deepEqual(await outcomesOf(answers, ({ source }) => source.last()), ['the server is away', 'HTTP 200']);
});

void test('POST /api/backup gives the file, with what the header tells of it', async () => {
  const { calls, source } = filed(TOLD);
  const { told, content } = await source.make();
  assert.deepEqual([told, await new Response(content).text(), calls], [TOLD, 'invented data', ['POST /api/backup']]);
});

void test('the reason the server made no file is the rejection', async () => {
  const { source } = answering({ error: 'Only the owner of this copy saves all of its data' }, { status: 403 });
  await assert.rejects(source.make(), /^NoAccessError: Only the owner of this copy saves all of its data$/u);
});

void test('a file with nothing told of it, or not all, and an answer with no file are errors', async () => {
  const headers = { 'X-Vikha-Backup': JSON.stringify(TOLD) };
  const untold = (['at', 'bytes', 'items', 'payments', 'people'] as const).map((key) =>
    filed({ ...TOLD, [key]: null }),
  );
  const answers = [answering(streamOf()), ...untold, answering(null, { headers })];
  assert.deepEqual(await outcomesOf(answers, ({ source }) => source.make()), Array(7).fill('HTTP 200'));
});

void test('PUT /api/backup tells the server the moment of the file the person has', async () => {
  const { calls, source } = answering({ backup: { at: '2027-01-15T08:00:00Z' } });
  await source.kept('2027-01-15T08:00:00.000Z');
  assert.deepEqual(calls, ['PUT /api/backup {"at":"2027-01-15T08:00:00.000Z"}']);
});

void test('the reason the server kept no moment is the rejection, and so is another answer', async () => {
  const refusal = 'The data cannot have been saved later than now';
  const answers = [answering({ error: refusal }, { status: 422 }), answering({})];
  assert.deepEqual(await outcomesOf(answers, ({ source }) => source.kept(TOLD.at)), [refusal, 'HTTP 200']);
});
