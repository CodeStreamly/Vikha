// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The updater as its command starts it: the copy's folder and the shared secret are required, every request without
 * the secret is refused, and the command serves until it is told to stop.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { test } from 'vitest';
import { startUpdater, updaterBuild, updaterSetup } from '../../src/commands.ts';
import { folder, KeptReports, servedUntilStopped } from '../serving.ts';

/** A copy's folder with its `.env` and the updater's secret, and the updater's environment over it. */
function updaterEnv(): Record<string, string> {
  const root = folder();
  writeFileSync(join(root, '.env'), 'VIKHA_VERSION=1.4.0\n');
  writeFileSync(join(root, 'updater_secret'), 'shared-secret\n');
  return { VIKHA_FOLDER: root, VIKHA_UPDATER_SECRET_FILE: join(root, 'updater_secret'), PORT: '0' };
}

/** The port a server listens on. */
function portOf(server: Server): number {
  const address = server.address();
  return typeof address === 'object' && address !== null ? address.port : 0;
}

test('the updater answers its progress only with the secret, nothing run yet', async () => {
  const server = await startUpdater(updaterEnv(), new KeptReports());
  try {
    const url = `http://127.0.0.1:${String(portOf(server))}/progress`;
    const refused = await fetch(url);
    const given = await fetch(url, { headers: { Authorization: 'Bearer shared-secret' } });
    assert.deepEqual(
      [refused.status, given.status, await given.json()],
      [401, 200, { progress: { state: 'idle', target: null, from: null, step: null, lines: [] } }],
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('the updater refuses to start without the copy folder or the secret', async () => {
  const { VIKHA_UPDATER_SECRET_FILE: secret = '' } = updaterEnv();
  await assert.rejects(
    startUpdater({ VIKHA_UPDATER_SECRET_FILE: secret }, new KeptReports()),
    /the updater needs VIKHA_FOLDER and its secret/u,
  );
  await assert.rejects(startUpdater({ VIKHA_FOLDER: folder() }, new KeptReports()), /VIKHA_FOLDER and its secret/u);
});

test('the updater command serves until it is told to stop, then ends with 0', async () => {
  const { code, logged } = await servedUntilStopped(['updater'], updaterEnv());
  assert.equal(code, 0);
  assert.match(logged, /"message":"The updater on port \d+"/u);
  assert.doesNotMatch(logged, /"level":"error"/u);
});

test("the updater runs the image's upgrade script over the copy and asks the app's health, on port 8090", () => {
  assert.deepEqual(updaterSetup({}, '/srv/acme'), {
    script: {
      shell: 'bash',
      path: '/app/deploy/upgrade.sh',
      folder: '/srv/acme',
      env: { VIKHA_COMPOSE_FILE: '/srv/acme/compose.yaml', VIKHA_HEALTH_URL: 'http://gantt:8080/health' },
    },
    port: 8090,
  });
});

test('the updater knows the build it is by its image: the product version, its commit with the mark, and its moment', () => {
  const { version, ...made } = updaterBuild({ VIKHA_BUILD: 'abc1234+changes', VIKHA_BUILT_AT: '2026-12-21T09:30:00Z' });
  assert.match(version, /^\d+\.\d+\.\d+$/u);
  assert.deepEqual(made, { build: 'abc1234+changes', builtAt: '2026-12-21T09:30:00Z' });
});

test('the upgrade script, the health address and the port can each be set', () => {
  const { script, port } = updaterSetup(
    { VIKHA_UPGRADE_SCRIPT: '/opt/up.sh', VIKHA_HEALTH_URL: 'http://app:9000/health', PORT: '9100' },
    '/srv/acme',
  );
  assert.deepEqual([script.path, script.env['VIKHA_HEALTH_URL'], port], ['/opt/up.sh', 'http://app:9000/health', 9100]);
});
