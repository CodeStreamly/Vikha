// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * All of the copy's data as a file over HTTP (#260): given to the owner of the copy alone, on its own machine too once
 * a person is named, with what it holds told beside it; the owner alone says that they have it, and anybody else is not
 * even told when it was last saved.
 *
 * @remarks
 * The copy is the one Acme and Lumen Works share (`test/sharedCopy.ts`): Nadia owns Acme, its first workspace, where
 * Omar edits the settings, Lee owns Lumen Works and Ola is in neither.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { z } from 'zod';
import { makeApp } from '../../src/interface/http.ts';
import { backupOver, MemoryBackupLog, MemoryDataFiles } from '../backingUp.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { MACHINE, makeAcme, SERVER, sharedCopy } from '../sharedCopy.ts';

/** The copy answering this host, its data saved in memory. */
async function backingUp(host = SERVER) {
  const [files, log] = [new MemoryDataFiles(), new MemoryBackupLog()];
  const copy = await sharedCopy(host, { backup: backupOver(files, log) });
  const save = (who: string, more: Record<string, string> = {}): Promise<Response> => {
    const headers = { Host: host, Cookie: `vikha_access=${who}-1`, 'X-Request-Id': 'asked-001', ...more };
    return Promise.resolve(copy.app.fetch(new Request(`https://${host}/api/backup`, { method: 'POST', headers })));
  };
  return { ...copy, files, log, save };
}

/** When the file the owner says they have was made: a minute before the tests' now. */
const AT = '2027-01-15T07:59:00.000Z';

/** That whoever sends it has the file of that moment. */
const HAS = ['PUT', '/api/backup'] as const;

/** Every place a copy lives. */
const PLACES = [
  ['a server', SERVER],
  ['its own machine', MACHINE],
] as const;

test.each(PLACES)('on %s the copy’s owner is given the file, with what it holds beside it', async (_, host) => {
  const { save, log } = await backingUp(host);
  const answer = await save('nadia');
  const named = ['Content-Type', 'Content-Length', 'Content-Disposition', 'Cache-Control', 'X-Request-Id'];
  assert.deepEqual(
    [answer.status, ...[...named, 'X-Vikha-Backup'].map((name) => answer.headers.get(name))],
    [
      ...[200, 'application/octet-stream', '13', 'attachment', 'no-store', 'asked-001'],
      '{"at":"2027-01-15T08:00:00.000Z","bytes":13,"items":7,"payments":5,"people":3}',
    ],
  );
  assert.deepEqual([await answer.text(), log.at], ['invented data', null]);
});

test.each(PLACES)('on %s the owner says that they have the file, and its moment is the last one', async (_, host) => {
  const { send, log } = await backingUp(host);
  const older = '2026-12-29T21:05:00.000Z';
  const answers = [await send('nadia', HAS, { at: AT }), await send('nadia', HAS, { at: older })];
  assert.deepEqual(answers, [
    [200, { backup: { at: '2027-01-15T07:59:00.000Z' } }],
    [200, { backup: { at: '2027-01-15T07:59:00.000Z' } }],
  ]);
  assert.equal(log.at, '2027-01-15T07:59:00.000Z');
});

const OWNERS_ALONE = 'Only the owner of this copy saves all of its data';

test.each([
  ['the owner of another workspace', 'a server', 'lee', OWNERS_ALONE],
  ['one who edits the settings of the first workspace', 'a server', 'omar', OWNERS_ALONE],
  ['a member of the first workspace', 'a server', 'dana', OWNERS_ALONE],
  ['one in no workspace', 'a server', 'ola', OWNERS_ALONE],
  ['the owner of another workspace', 'its own machine', 'lee', OWNERS_ALONE],
  ['one who edits the settings of the first workspace', 'its own machine', 'omar', OWNERS_ALONE],
  ['a member of the first workspace', 'its own machine', 'dana', 'You may not edit the settings of this workspace'],
  ['one in no workspace', 'its own machine', 'ola', 'You are not in this workspace'],
] as const)('%s, on %s, is given no file and keeps no moment', async (_who, place, name, why) => {
  const { save, send, files, log } = await backingUp(place === 'a server' ? SERVER : MACHINE);
  const answer = await save(name);
  assert.deepEqual([answer.status, await answer.json(), files.made], [403, { error: why }, 0]);
  assert.deepEqual([await send(name, HAS, { at: AT }), log.at], [[403, { error: why }], null]);
});

test.each(PLACES)('on %s one who owns the copy no more once the file is made is not given it', async (_, host) => {
  const { files, store, moment, save } = await backingUp(host);
  const { promise, resolve } = Promise.withResolvers<undefined>();
  files.ready = promise.then(() => undefined);
  const answer = save('nadia');
  await files.asked;
  store.kept = makeAcme('omar');
  moment.at += 5;
  resolve(undefined);
  const given = await answer;
  assert.deepEqual([given.status, await given.json()], [403, { error: OWNERS_ALONE }]);
  await files.left;
});

test.each(PLACES)('on %s one nobody signed in as is refused both (401)', async (_, host) => {
  const { app, files, log } = await backingUp(host);
  const [url, headers] = [`https://${host}/api/backup`, { Host: host }];
  const statuses = [
    (await app.fetch(new Request(url, { method: 'POST', headers }))).status,
    (await app.fetch(new Request(url, { method: 'PUT', headers, body: JSON.stringify({ at: AT }) }))).status,
  ];
  assert.deepEqual([statuses, files.made, log.at], [[401, 401], 0, null]);
});

test('a page of another site is refused both, even in the owner’s browser', async () => {
  const { app, save, files, log } = await backingUp();
  const foreign = { Origin: 'https://attacker.example' };
  const headers = { Host: SERVER, Cookie: 'vikha_access=nadia-1', ...foreign };
  const told = new Request(`https://${SERVER}/api/backup`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ at: AT }),
  });
  const answers = [await save('nadia', foreign), await app.fetch(told)];
  assert.deepEqual(await Promise.all(answers.map(async (one) => [one.status, await one.json()])), [
    [403, { error: 'This server answers only on this machine' }],
    [403, { error: 'This server answers only on this machine' }],
  ]);
  assert.deepEqual([files.made, log.at], [0, null]);
});

test('a body that tells no moment of a file is refused (400), and no moment is kept', async () => {
  const { send, log } = await backingUp();
  const bodies = [undefined, {}, { at: null }, { at: 'yesterday' }, { at: '2027-02-30T08:00:00.000Z' }];
  const answers: Awaited<ReturnType<typeof send>>[] = [];
  for (const body of [...bodies, { at: '2027-01-15' }, { at: AT, by: 'Omar' }]) {
    answers.push(await send('nadia', HAS, body));
  }
  assert.deepEqual([answers.map(([status]) => status), log.at], [[400, 400, 400, 400, 400, 400, 400], null]);
  assert.deepEqual(answers.at(-1)?.[1], {
    error: 'not a moment of a saved file the chart sends: Unrecognized key: "by"',
  });
});

test('a moment later than the server’s now is refused with the reason, and is not kept', async () => {
  const { send, log } = await backingUp();
  assert.deepEqual(
    [await send('nadia', HAS, { at: '2027-01-15T08:00:01.000Z' }), log.at],
    [[422, { error: 'The data cannot have been saved later than now' }], null],
  );
});

test.each(PLACES)('on %s when the data was last saved is told to the copy’s owner alone', async (_, host) => {
  const { send, log } = await backingUp(host);
  const before = await send('nadia', ['GET', '/api/backup']);
  log.at = '2026-12-03T18:15:00Z';
  const each = [
    await send('nadia', ['GET', '/api/backup']),
    await send('omar', ['GET', '/api/backup']),
    await send('dana', ['GET', '/api/backup']),
    await send('lee', ['GET', '/api/backup']),
  ];
  assert.deepEqual(before, [200, { backup: { at: null } }]);
  assert.deepEqual(each, [
    [200, { backup: { at: '2026-12-03T18:15:00Z' } }],
    [200, { backup: null }],
    [200, { backup: null }],
    [200, { backup: null }],
  ]);
});

/** A copy on its own machine that names nobody, its data saved so; `ask` sends it the request with this method. */
async function unnamed(files: MemoryDataFiles, reports = new KeptReports(), log = new MemoryBackupLog()) {
  const root = folder();
  const backup = backupOver(files, log);
  const app = makeApp({ ...(await services(root, reports)), backup }, { static: root, hosts: new Set() });
  const headers = { Host: '127.0.0.1', 'Content-Type': 'application/json', 'Content-Length': '33' };
  return async (method: string, body: string | null = null): Promise<Response> =>
    await app.fetch(new Request('http://127.0.0.1/api/backup', { method, headers, body }));
}

test('a copy on its own machine that names nobody gives the file to whoever is at it', async () => {
  const ask = await unnamed(new MemoryDataFiles());
  const [told, saved, has] = [await ask('GET'), await ask('POST'), await ask('PUT', JSON.stringify({ at: AT }))];
  assert.deepEqual([told.status, await told.json()], [200, { backup: { at: null } }]);
  assert.deepEqual([saved.status, await saved.text()], [200, 'invented data']);
  assert.deepEqual([has.status, await has.json()], [200, { backup: { at: '2027-01-15T07:59:00.000Z' } }]);
});

test('a moment that could not be kept is a failure of the server, and is reported', async () => {
  const [reports, log, away] = [new KeptReports(), new MemoryBackupLog(), new Error('the database is away')];
  log.keep = () => Promise.reject(away);
  const ask = await unnamed(new MemoryDataFiles(), reports, log);
  const { status } = await ask('PUT', JSON.stringify({ at: AT }));
  assert.deepEqual([status, reports.reports.map(([reported]) => reported)], [500, [away]]);
});

test('while one file is being made another is refused with the reason', async () => {
  const { files, save } = await backingUp();
  const { promise, resolve } = Promise.withResolvers<undefined>();
  files.ready = promise.then(() => undefined);
  const first = save('nadia');
  const second = await save('nadia');
  resolve(undefined);
  assert.deepEqual(
    [second.status, await second.json(), (await first).status],
    [422, { error: 'The data is being saved already: wait for that file' }, 200],
  );
});

test('a file that could not be made is said with why, and reported', async () => {
  const [reports, files] = [new KeptReports(), new MemoryDataFiles()];
  const why = new Error('pg_dump: error: the server went away\nand more');
  files.failure = why;
  const answer = await (await unnamed(files, reports))('POST');
  const { error } = z.object({ error: z.string() }).parse(await answer.json());
  assert.deepEqual(
    [answer.status, error, reports.reports.map(([reported]) => reported)],
    [502, 'The data could not be saved to a file: pg_dump: error: the server went away', [why]],
  );
});
