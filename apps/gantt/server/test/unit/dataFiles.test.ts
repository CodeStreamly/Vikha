// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A file of all the data as pg_dump makes it (#260): what pg_dump is told and what it is not, that nothing of the data
 * stays on the disk, why a file could not be made, and that its making ends once it is called off.
 *
 * @remarks
 * pg_dump is a script of the test's own here (`test/pgDumping.ts`). The real one runs in the image (`scripts/checks/image.sh`).
 */
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { PgDumpFiles } from '../../src/infrastructure/dataFiles.ts';
import { DUMPS, ENDS_SLOWLY, makeDatabaseUrl, pgDump, type PgDump } from '../pgDumping.ts';

/** The database of these tests, its password with a character a URL encodes. */
const URL_GIVEN = makeDatabaseUrl('s%40crt');

/** The signal of one who waits for the file to its end. */
const STAYS = new AbortController().signal;

/** A pg_dump that does this, beside a server whose temporary folder is its empty one. */
function dumping(does?: string): PgDump {
  const made = pgDump(does);
  vi.stubEnv('TMPDIR', made.disk);
  return made;
}

/** A file made and left unread, for what pg_dump is told: one that is neither read nor left stays open. */
async function madeAndLeft(files: PgDumpFiles): Promise<void> {
  const { content } = await files.make(STAYS);
  await content.cancel();
}

afterEach(() => {
  vi.unstubAllEnvs();
});

test('the file holds what pg_dump wrote, and is off the disk before it is read', async () => {
  const { command, disk } = dumping();
  const { bytes, content } = await new PgDumpFiles(URL_GIVEN, { command }).make(STAYS);
  assert.deepEqual([bytes, readdirSync(disk)], [13, []]);
  assert.equal(await new Response(content).text(), 'invented data');
});

test('a file longer than one piece is read whole', async () => {
  const { command } = dumping(`head -c 200000 /dev/zero | tr '\\0' 'v' > "$file"`);
  const { bytes, content } = await new PgDumpFiles(URL_GIVEN, { command }).make(STAYS);
  assert.equal(bytes, 200_000);
  assert.equal(await new Response(content).text(), 'v'.repeat(200_000));
});

test('pg_dump is told the database without its password, the form of the copy’s nightly dumps, and how long to wait for a table', async () => {
  const { command, told, disk } = dumping();
  await madeAndLeft(new PgDumpFiles(URL_GIVEN, { command }));
  const args = told('args');
  assert.deepEqual(args.slice(0, -1), [
    '--format=custom',
    '--schema=public',
    '--no-password',
    '--lock-wait-timeout=10000',
    `--dbname=${makeDatabaseUrl()}`,
  ]);
  assert.match(args.at(-1) ?? '', new RegExp(`^--file=${disk}/vikha-data-[^/]+/data\\.dump$`, 'u'));
});

test('pg_dump is given the password in its environment, and nothing else the server holds there', async () => {
  vi.stubEnv('VIKHA_KEY', 'invented-key');
  const { command, told } = dumping();
  await madeAndLeft(new PgDumpFiles(URL_GIVEN, { command }));
  const given = told('env').filter((line) => /^(PG|VIKHA|DATABASE)/u.test(line));
  assert.deepEqual(given.toSorted(), ['PGCONNECT_TIMEOUT=15', 'PGPASSWORD=s@crt']);
});

test('a database without a password is asked with none', async () => {
  const { command, told } = dumping();
  await madeAndLeft(new PgDumpFiles(makeDatabaseUrl(), { command }));
  assert.deepEqual(
    told('env').filter((line) => line.startsWith('PGPASSWORD')),
    [],
  );
});

test('a pg_dump that ends badly says why in its first line, keeps the whole beside it, and leaves nothing on the disk', async () => {
  const says = `echo 'pg_dump: error: the server went away' >&2; echo 'a second line' >&2; exit 1`;
  const { command, disk } = dumping(`${DUMPS}; ${says}`);
  const making = new PgDumpFiles(URL_GIVEN, { command }).make(STAYS);
  const failure: unknown = await making.catch((error: unknown) => error);
  assert.ok(failure instanceof Error && failure.cause instanceof Error);
  assert.equal(failure.message, 'pg_dump: error: the server went away');
  assert.match(failure.cause.message, /^Command failed: /u);
  assert.deepEqual(readdirSync(disk), []);
});

test('a pg_dump that was not given a table in time is told as a busy database, to be asked again', async () => {
  const says = 'pg_dump: error: query failed: ERROR:  canceling statement due to statement timeout';
  const { command } = dumping(`echo '${says}' >&2; echo 'pg_dump: detail: Query was: LOCK TABLE' >&2; exit 1`);
  await assert.rejects(
    new PgDumpFiles(URL_GIVEN, { command }).make(STAYS),
    /^Error: a table of the database was busy for too long: try again in a minute$/u,
  );
});

test('a pg_dump that ends badly and says nothing is told by its code', async () => {
  const { command } = dumping('exit 3');
  await assert.rejects(new PgDumpFiles(URL_GIVEN, { command }).make(STAYS), /^Error: pg_dump ended with code 3$/u);
});

test('a copy that has no pg_dump says so', async () => {
  const { disk } = dumping();
  const making = new PgDumpFiles(URL_GIVEN, { command: join(disk, 'none') }).make(STAYS);
  await assert.rejects(making, /^Error: this copy has no pg_dump to save the data with$/u);
  assert.deepEqual(readdirSync(disk), []);
});

test('a pg_dump that takes too long is stopped, and leaves nothing on the disk', async () => {
  const { command, disk } = dumping('exec sleep 30');
  const making = new PgDumpFiles(URL_GIVEN, { command, longest: 200 }).make(STAYS);
  await assert.rejects(making, /^Error: pg_dump was stopped: it took longer than it may$/u);
  assert.deepEqual(readdirSync(disk), []);
});

test('a file read to its end, and one left before it, are both closed', async () => {
  const { command } = dumping();
  const files = new PgDumpFiles(URL_GIVEN, { command });
  const open = (): string[] => readdirSync('/dev/fd');
  await new Response((await files.make(STAYS)).content).text();
  const before = open();
  await new Response((await files.make(STAYS)).content).text();
  await (await files.make(STAYS)).content.cancel();
  assert.deepEqual(
    open().filter((one) => !before.includes(one)),
    [],
  );
});

test('a making called off ends pg_dump, and what it wrote is taken off the disk only once it has ended', async () => {
  const { command, disk, begun, told } = dumping(ENDS_SLOWLY);
  const leaving = new AbortController();
  const making = new PgDumpFiles(URL_GIVEN, { command }).make(leaving.signal);
  await begun();
  leaving.abort();
  await assert.rejects(making, { name: 'AbortError' });
  assert.deepEqual([told('ended'), readdirSync(disk)], [['data.dump'], []]);
});

test('a making called off before pg_dump was started starts none, and leaves nothing on the disk', async () => {
  const { disk } = dumping();
  const making = new PgDumpFiles(URL_GIVEN, { command: join(disk, 'none') }).make(AbortSignal.abort());
  await assert.rejects(making, { name: 'AbortError' });
  assert.deepEqual(readdirSync(disk), []);
});

test('a making called off once the file is made changes nothing of it', async () => {
  const { command } = dumping();
  const leaving = new AbortController();
  const { content } = await new PgDumpFiles(URL_GIVEN, { command }).make(leaving.signal);
  leaving.abort();
  assert.equal(await new Response(content).text(), 'invented data');
});
