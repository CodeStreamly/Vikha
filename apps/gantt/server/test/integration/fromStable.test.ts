// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The records the check of a step from the last Stable puts in (`scripts/checks/from_stable.json`) are ones this server
 * takes, keeps and answers the same after it starts again: what the check does before a release with two images is done
 * here with one version, by its own program, so a change of a body, a route or a table is red here and not first there.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { sql, type Kysely } from 'kysely';
import { test, vi } from 'vitest';
import { z } from 'zod';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { foundUp } from '../../src/infrastructure/files.ts';
import { folder, servedUntilStopped } from '../serving.ts';
import { withAppDatabase } from './databases.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

const CHECK = foundUp('scripts/checks/from_stable.py', import.meta.dirname);

/** A release newer than any the records name, so that none of them is left out. */
const NEXT = '999.0.0';

/** What the check's program prints for this command; it fails with the program's own words. */
async function decided(...asked: readonly string[]): Promise<string> {
  const { stdout } = await promisify(execFile)('python3', [CHECK, ...asked], { maxBuffer: 2 ** 26 });
  return stdout;
}

/** A port nobody listens on. */
async function freePort(): Promise<string> {
  const server = createServer();
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const { port } = z.object({ port: z.number() }).parse(server.address());
  server.close();
  await once(server, 'close');
  return String(port);
}

/** How many rows each table holds, as `scripts/backups.sh` counts them: `<table> <rows>`, one on a line. */
async function rowCounts(db: Kysely<Database>): Promise<string> {
  const tables = await sql<{ name: string }>`
    SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`.execute(db);
  const lines: string[] = [];
  for (const { name } of tables.rows) {
    const counted = await sql<{ rows: string }>`SELECT count(*)::text AS rows FROM ${sql.table(name)}`.execute(db);
    lines.push(`${name} ${counted.rows[0]?.rows ?? '0'}`);
  }
  return lines.join('\n');
}

/**
 * What `compare` is asked about a copy over this database that was filled, read, stopped, started again and read again.
 *
 * @remarks
 * Both starts are on one port and one folder, as a copy's are: an agent's rights name the address they were given at,
 * and the secrets are sealed with the folder's key. `stopped` runs while the copy is stopped.
 */
async function startedAgain(url: string, stopped: () => Promise<unknown>): Promise<readonly string[]> {
  const [root, port] = [folder(), await freePort()];
  const file = (name: string): string => join(root, name);
  const signIn = { VIKHA_SIGN_IN_URL: 'http://signin.invalid/auth/v1', VIKHA_SIGN_IN_KEY: 'public-key' };
  const env = { ...signIn, VIKHA_SIGN_IN_WAYS: 'google', CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
  const serving = { ...env, TEAM_FILE: file('none.toml'), PORT: port };
  const at = `http://127.0.0.1:${port}`;
  const read = async (into: string): Promise<void> => {
    await writeFile(file(into), await decided('read', at, file('kept')));
  };
  await servedUntilStopped([], serving, async () => {
    await writeFile(file('kept'), await decided('fill', at, 'one', NEXT));
    await read('was');
  });
  await stopped();
  await servedUntilStopped([], serving, () => read('now'));
  await writeFile(file('manifest'), '{"releases": []}');
  return [file('was'), file('now'), NEXT, file('manifest')];
}

test('AC1, AC2: every table a person fills has its record, and all of them are answered the same after a new start', async () => {
  await withAppDatabase(async (db, url) => {
    const counts = join(folder(), 'rows');
    const answers = await startedAgain(url, async () => writeFile(counts, await rowCounts(db)));
    assert.deepEqual([await decided('tables', counts), await decided('compare', ...answers)], ['', '']);
  });
}, 120_000);

test('AC3: a record that is not there after the new start is named', async () => {
  await withAppDatabase(async (db, url) => {
    const answers = await startedAgain(url, () => db.deleteFrom('person_notes').execute());
    const named =
      /from-stable: Acme: \/api\/notes notes\.[\w-]+ is gone, it was \{"text": "Ask about the spring", "at": ".+"\}/u;
    await assert.rejects(decided('compare', ...answers), named);
  });
}, 120_000);
