// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Saving all of the copy's data to a file (#260): what is told of it, that its making ends once it is called off, and
 * that the data counts as saved only once whoever asked for the file says they have it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LostAnswerError } from '../../src/application/ports.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import { awayAfter } from '../awayAfter.ts';
import { backupOver, MemoryBackupLog, MemoryDataFiles } from '../backingUp.ts';

/** The signal of one who waits for the file to its end. */
const STAYS = new AbortController().signal;

/** The service over files and a moment kept in memory, with both. */
function backingUp() {
  const [files, log] = [new MemoryDataFiles(), new MemoryBackupLog()];
  return { files, log, service: backupOver(files, log) };
}

test('the file comes with its moment, its length and what it holds, and its bytes are the data', async () => {
  const { service } = backingUp();
  const { content, ...told } = await service.take(STAYS);
  assert.deepEqual(told, { at: '2027-01-15T08:00:00.000Z', bytes: 13, items: 7, payments: 5, people: 3 });
  assert.equal(await new Response(content).text(), 'invented data');
});

test('the data counts as saved once whoever asked for the file says they have it, and not when it was read out', async () => {
  const { service } = backingUp();
  const { content, at } = await service.take(STAYS);
  await new Response(content).text();
  const before = await service.last();
  assert.deepEqual(
    [before, await service.kept(at), await service.last()],
    [null, '2027-01-15T08:00:00.000Z', '2027-01-15T08:00:00.000Z'],
  );
});

test('a moment later than now is refused, and the last one stays', async () => {
  const { service } = backingUp();
  await service.kept('2027-01-15T07:59:00.000Z');
  const later = new RefusedError('The data cannot have been saved later than now');
  await assert.rejects(service.kept('2027-01-15T08:00:00.001Z'), later);
  assert.equal(await service.last(), '2027-01-15T07:59:00.000Z');
});

test('one who tells of an older file is answered when the data was last saved', async () => {
  const { service } = backingUp();
  await service.kept('2027-01-15T08:00:00.000Z');
  assert.equal(await service.kept('2027-01-14T08:00:00.000Z'), '2027-01-15T08:00:00.000Z');
});

test('a moment that was kept is told as maybe kept when it could not be read again', async () => {
  const { service, log } = backingUp();
  const back = awayAfter([log, 'keep'], [log, 'last']);
  await assert.rejects(service.kept('2027-01-15T08:00:00.000Z'), LostAnswerError);
  back();
  assert.equal(await service.last(), '2027-01-15T08:00:00.000Z');
});

test('a file left before its end is let go, and the data does not count as saved', async () => {
  const { service, files } = backingUp();
  const { content } = await service.take(STAYS);
  await content.cancel();
  await files.left;
  assert.equal(await service.last(), null);
});

test('while one file is being made another is refused, and once it is made the next one is', async () => {
  const { service, files } = backingUp();
  const { promise, resolve } = Promise.withResolvers<undefined>();
  files.ready = promise.then(() => undefined);
  const first = service.take(STAYS);
  await assert.rejects(service.take(STAYS), new RefusedError('The data is being saved already: wait for that file'));
  resolve(undefined);
  await first;
  await service.take(STAYS);
  assert.equal(files.made, 2);
});

test('a file that could not be made leaves the way open for the next', async () => {
  const { service, files } = backingUp();
  files.failure = new Error('no room on the disk');
  await assert.rejects(service.take(STAYS), /^Error: no room on the disk$/u);
  files.failure = null;
  await service.take(STAYS);
  assert.equal(files.made, 1);
});

test('a making called off makes no file, and the next one starts at once', async () => {
  const { service, files } = backingUp();
  await assert.rejects(service.take(AbortSignal.abort()), { name: 'AbortError' });
  await service.take(STAYS);
  assert.equal(files.made, 1);
});

test('nothing is made when what the copy holds could not be counted', async () => {
  const { service, files, log } = backingUp();
  log.counts = () => Promise.reject(new Error('the database is away'));
  await assert.rejects(service.take(STAYS), /^Error: the database is away$/u);
  assert.equal(files.made, 0);
});
