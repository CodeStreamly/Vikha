// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The making of a file of all the data ends with whoever asked for it (#260): when they leave and when the server stops,
 * pg_dump is ended, nothing of the data stays on the disk and nothing is reported.
 *
 * @remarks
 * pg_dump is a script of the test's own here (`test/pgDumping.ts`), on a copy on its own machine that names nobody.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { afterEach, test, vi } from 'vitest';
import { PgDumpFiles } from '../../src/infrastructure/dataFiles.ts';
import { closeWithin } from '../../src/infrastructure/shutdown.ts';
import { makeApp } from '../../src/interface/http.ts';
import { listener } from '../../src/interface/server.ts';
import { askInMemory } from '../askedInMemory.ts';
import { backupOver, MemoryBackupLog } from '../backingUp.ts';
import { DUMPS, GOES_ON, makeDatabaseUrl, pgDump, type PgDump } from '../pgDumping.ts';
import { folder, KeptReports, services } from '../serving.ts';

afterEach(() => {
  vi.unstubAllEnvs();
});

/** A server that saves its data by this pg_dump, its temporary folder the empty one of it, and what it answered. */
async function saving({ command, disk }: PgDump) {
  const [root, reports, answers] = [folder(), new KeptReports(), new Array<number>()];
  vi.stubEnv('TMPDIR', disk);
  const backup = backupOver(new PgDumpFiles(makeDatabaseUrl(), { command }), new MemoryBackupLog());
  const app = makeApp({ ...(await services(root, reports)), backup }, { static: root, hosts: new Set() });
  const answering = async (request: Request): Promise<Response> => {
    const answer = await app.fetch(request);
    answers.push(answer.status);
    return answer;
  };
  /** What came of the first request, once it was answered, whether or not anybody was there to hear. */
  const outcome = async (): Promise<unknown[]> => {
    await vi.waitFor(() => {
      assert.equal(answers.length, 1);
    }, 10_000);
    return [answers[0], readdirSync(disk), reports.reports];
  };
  return { server: createServer(listener(answering, reports)), outcome };
}

test('when the owner leaves, pg_dump is ended with nothing left or reported, and the next press starts at once', async () => {
  const dump = pgDump(`if [ -e "$folder/begun" ]; then ${DUMPS}; else ${GOES_ON}; fi`);
  const { server, outcome } = await saving(dump);
  const { answer, leave } = askInMemory(server, 'POST /api/backup');
  await dump.begun();
  const before = readdirSync(dump.disk).length;
  leave();
  await assert.rejects(answer, /^Error: the tab was closed$/u);
  const came = await outcome();
  const next = await askInMemory(server, 'POST /api/backup').answer;
  assert.deepEqual([before, came, next], [1, [499, [], []], [200, 'invented data']]);
});

test('when the server stops, pg_dump is ended with it, and nothing of the data is left on the disk', async () => {
  const dump = pgDump(GOES_ON);
  const { server, outcome } = await saving(dump);
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const asked = fetch(`http://127.0.0.1:${String(port)}/api/backup`, { method: 'POST' });
  await dump.begun();
  const closed: Promise<unknown> = once(server, 'close');
  closeWithin(server, 20);
  await assert.rejects(asked, /^TypeError: fetch failed$/u);
  await closed;
  assert.deepEqual(await outcome(), [499, [], []]);
});
