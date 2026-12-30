// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The lock of a copy on its way from the environment to every request: the server started as it is in use. */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { test } from 'vitest';
import { z } from 'zod';
import { start } from '../../src/wiring.ts';
import { logged } from '../logging.ts';
import { folder, KeptReports } from '../serving.ts';
import { FIXTURES } from '../support.ts';
import { withDatabase } from './databases.ts';

/** A login and a password before the whole of a copy, as its environment gives them. */
const LOCK = { VIKHA_LOCK_LOGIN: 'acme', VIKHA_LOCK_PASSWORD: 'x'.repeat(20) };

/** What a server is asked while it runs. */
type Asked<T> = (server: Server) => Promise<T>;

/**
 * What a copy started over an empty database with these settings beside its usual ones answers, and what its log says of
 * the lock; it is stopped after.
 */
function startedWith<T>(lock: Partial<typeof LOCK>, asked: Asked<T>): Promise<[T, unknown[]]> {
  return withDatabase(async (url) => {
    const root = folder();
    const usual = { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root, PORT: '0' };
    const env = { ...usual, DATABASE_URL: url, ...lock };
    const [{ server, stopped }, lines] = await logged(() => start(env, new KeptReports()));
    try {
      const said = lines.map(({ level, message }) => [level, message]);
      return [await asked(server), said.filter(([, message]) => String(message).startsWith('A login and a password'))];
    } finally {
      server.closeAllConnections();
      server.close();
      await stopped;
    }
  });
}

/** What a server answers at these paths with no login: the status, and what it tells the browser to ask for. */
function answersOf(server: Server, paths: readonly string[]): Promise<[number, string | null][]> {
  const { port } = z.object({ port: z.number() }).parse(server.address());
  return Promise.all(
    paths.map(async (path) => {
      const answer = await fetch(`http://127.0.0.1:${String(port)}${path}`);
      return [answer.status, answer.headers.get('WWW-Authenticate')];
    }),
  );
}

test('a copy started with a login and a password asks for them before anything, and says in its log that it does', async () => {
  const [told, said] = await startedWith(LOCK, (server) => answersOf(server, ['/', '/api/plan', '/health']));
  const asks = 'Basic realm="Vikha", charset="UTF-8"';
  assert.deepEqual(told, [
    [401, asks],
    [401, asks],
    [200, null],
  ]);
  assert.deepEqual(said, [['info', 'A login and a password before the whole copy: asked']]);
});

test('a copy started without them asks for none, and says so in its log', async () => {
  const [told, said] = await startedWith({}, (server) => answersOf(server, ['/health']));
  assert.deepEqual(told, [[200, null]]);
  assert.deepEqual(said, [['info', 'A login and a password before the whole copy: none']]);
});
