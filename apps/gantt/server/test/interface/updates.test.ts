// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Versions and updates over HTTP: the app's `/api/updates` (status, start, refusals), and the updater's own routes,
 * which answer nothing without the secret and refuse what is not a published release newer than the copy runs.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { UpdateService } from '../../src/application/updates.ts';
import { UpdateRunner } from '../../src/application/updating.ts';
import { hasSecret, serveUpdater } from '../../src/interface/updater.ts';
import { folder, get, KeptReports, running, services } from '../serving.ts';
import {
  buttonOf,
  FakeReleases,
  FakeUpdater,
  FakeUpgrade,
  makeRunnerPorts,
  progressOf,
  RUNNING,
  statusOf,
} from '../updating.ts';
import { KeptChannel } from '../channelFakes.ts';

/** Run the body with the app over the fixtures and this update service. */
async function app<T>(updates: UpdateService, body: (url: string) => Promise<T>): Promise<T> {
  const root = folder();
  const served = { ...(await services(root, new KeptReports())), updates };
  return running(served, root, body);
}

/** Run the body with an updater whose secret is `s3cret`, over the fakes. */
async function updater<T>(
  body: (url: string, upgrade: FakeUpgrade) => Promise<T>,
  feed = new FakeReleases(),
): Promise<T> {
  const upgrade = new FakeUpgrade();
  const reporter = new KeptReports();
  const runner = new UpdateRunner(makeRunnerPorts(feed, upgrade, reporter));
  const server = await serveUpdater({ runner, secret: 's3cret', reporter }, 0);
  try {
    const address = server.address();
    return await body(
      `http://127.0.0.1:${String(typeof address === 'object' && address !== null ? address.port : 0)}`,
      upgrade,
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

/** The secret's header. */
const SECRET = { Authorization: 'Bearer s3cret' };

test('Settings reads the version, the newest release and how to update', async () => {
  const [status, body] = await app(new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater())), (url) =>
    get(`${url}/api/updates`),
  );
  assert.equal(status, 200);
  assert.deepEqual(body['updates'], statusOf());
});

test('the button starts the update (202), a refusal is 422, a malformed body 400, a failing registry 502', async () => {
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater()));
  const answers = await app(updates, async (url) => [
    await get(`${url}/api/updates`, { method: 'POST', body: '{"version":"1.5.0"}' }),
    await get(`${url}/api/updates`, { method: 'POST', body: '{"version":"1.3.0"}' }),
    await get(`${url}/api/updates`, { method: 'POST', body: '{"to":"1.5.0"}' }),
  ]);
  assert.deepEqual(
    answers.map(([status, body]) => [status, body['progress'] ?? body['error']]),
    [
      [202, { state: 'running', target: '1.5.0', from: '1.4.0', step: null, lines: [] }],
      [422, '1.3.0 is not newer than the running 1.4.0'],
      [
        400,
        'not a request for an update the chart sends: Unrecognized key: "to" Invalid input: expected string, ' +
          'received undefined',
      ],
    ],
  );
  const updaterless = new UpdateService(RUNNING, new FakeReleases(), null);
  const failing = new UpdateService(RUNNING, new FakeReleases(new Error('down')), buttonOf(new FakeUpdater()));
  const [[status, body]] = await app(failing, async (url) => [
    await get(`${url}/api/updates`, { method: 'POST', body: '{"version":"1.5.0"}' }),
  ]);
  assert.deepEqual([status, body['error']], [502, 'The update could not start: down']);
  const [[refusedStatus]] = await app(updaterless, async (url) => [
    await get(`${url}/api/updates`, { method: 'POST', body: '{"version":"1.5.0"}' }),
  ]);
  assert.equal(refusedStatus, 422);
});

test('AC4: Settings switches the channel (200), a malformed choice is 400, one the environment holds 422', async () => {
  const channels = new KeptChannel();
  const chosen = new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { channels }));
  const locked = new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { byCopy: 'edge' }));
  const put = (url: string, body: string) => get(`${url}/api/updates/channel`, { method: 'PUT', body });
  const answers = await app(chosen, async (url) => [
    await put(url, '{"channel":"edge"}'),
    await put(url, '{"channel":"beta"}'),
  ]);
  const [[lockedStatus, lockedBody]] = await app(locked, async (url) => [await put(url, '{"channel":"stable"}')]);
  assert.deepEqual(
    [answers.map(([status, body]) => [status, body['channel'] ?? null]), channels.chosen?.channel, lockedStatus],
    [
      [
        [200, { value: 'edge', locked: false, by: "the copy's owner", at: '2026-12-20T15:00:00Z' }],
        [400, null],
      ],
      'edge',
      422,
    ],
  );
  assert.match(String(answers[1]?.[1]['error']), /^not a choice of the update channel the chart sends: /u);
  assert.equal(lockedBody['error'], "this copy's .env sets VIKHA_CHANNEL=edge, which Settings cannot change");
});

test('the updater answers nothing without its secret', async () => {
  const answers = await updater(async (url, upgrade) => [
    await get(`${url}/progress`),
    await get(`${url}/progress`, { headers: { Authorization: 'Bearer wrong' } }),
    await get(`${url}/update`, { method: 'POST', body: '{"version":"1.5.0"}' }),
    upgrade.ran,
  ]);
  assert.deepEqual(
    answers.slice(0, 3).map((answer) => (Array.isArray(answer) ? answer[0] : 0)),
    [401, 401, 401],
  );
  assert.deepEqual(answers[3], []);
});

test('the updater refuses a version that is not a published release and a downgrade', async () => {
  const answers = await updater(async (url) => [
    await get(`${url}/update`, { method: 'POST', body: '{"version":"9.9.9"}', headers: SECRET }),
    await get(`${url}/update`, { method: 'POST', body: '{"version":"1.3.0"}', headers: SECRET }),
  ]);
  assert.deepEqual(
    answers.map(([status, body]) => [status, body['error']]),
    [
      [422, '9.9.9 is not a published release'],
      [422, '1.3.0 is not newer than the running 1.4.0'],
    ],
  );
});

test('with the secret the updater starts a newer release and reports its progress', async () => {
  const [[started, body], [, progress], ran] = await updater(async (url, upgrade) => {
    const first = await get(`${url}/update`, { method: 'POST', body: '{"version":"1.5.0"}', headers: SECRET });
    return [first, await get(`${url}/progress`, { headers: SECRET }), upgrade.ran] as const;
  });
  assert.deepEqual([started, body['progress']], [202, progressOf({ state: 'running' })]);
  assert.deepEqual(progress['progress'], {
    state: 'done',
    target: '1.5.0',
    from: '1.4.0',
    step: 'backup',
    lines: ['upgrade: step download', 'upgrade: pulling 1.5.0', 'upgrade: step backup', 'upgrade: done'],
  });
  assert.deepEqual(ran, ['1.5.0']);
});

test('the updater says 400 for a body that is not an update, 502 when the registry cannot be read, 404 elsewhere', async () => {
  const answers = await updater(
    async (url) => [
      await get(`${url}/update`, { method: 'POST', body: '[]', headers: SECRET }),
      await get(`${url}/update`, { method: 'POST', body: '{"version":"1.5.0"}', headers: SECRET }),
      await get(`${url}/elsewhere`, { headers: SECRET }),
    ],
    new FakeReleases(new Error('the registry could not be reached')),
  );
  assert.deepEqual(
    answers.map(([status]) => status),
    [400, 502, 404],
  );
  assert.equal(answers[1]?.[1]['error'], 'The update could not be checked: the registry could not be reached');
});

/** A runner whose progress cannot be read: an unexpected failure. */
class BrokenRunner extends UpdateRunner {
  override progress(): never {
    throw new Error('the progress is lost');
  }
}

test('an unexpected failure in the updater is a 500 and a report', async () => {
  const reporter = new KeptReports();
  const runner = new BrokenRunner(makeRunnerPorts(new FakeReleases(), new FakeUpgrade(), reporter));
  const server = await serveUpdater({ runner, secret: 's3cret', reporter }, 0);
  try {
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const [status, body] = await get(`http://127.0.0.1:${String(port)}/progress`, { headers: SECRET });
    assert.deepEqual([status, body['error'], reporter.reports.length], [500, 'Something went wrong in the updater', 1]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('the secret is checked whole, and an empty secret lets nobody in', () => {
  assert.deepEqual(
    [
      hasSecret('Bearer s3cret', 's3cret'),
      hasSecret('Bearer s3cre', 's3cret'),
      hasSecret('s3cret', 's3cret'),
      hasSecret(undefined, 's3cret'),
      hasSecret('Bearer ', ''),
    ],
    [true, false, false, false, false],
  );
});

test('a check answers the status read now (200), or the reason the releases could not be read (502)', async () => {
  const found = await app(new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater())), (url) =>
    get(`${url}/api/updates/check`, { method: 'POST' }),
  );
  const failed = await app(new UpdateService(RUNNING, new FakeReleases(new Error('connect ETIMEDOUT')), null), (url) =>
    get(`${url}/api/updates/check`, { method: 'POST' }),
  );
  assert.deepEqual(
    [found, failed],
    [
      [200, { updates: statusOf() }],
      [
        502,
        {
          error: 'The check for updates failed: the releases could not be read: connect ETIMEDOUT',
          code: failed[1]['code'],
        },
      ],
    ],
  );
});

test('a choice that could not be kept is a reported 500, never told as a refusal', async () => {
  const [channels, reporter, root] = [new KeptChannel(), new KeptReports(), folder()];
  channels.keep = () => Promise.reject(new Error('the database did not answer'));
  const updates = new UpdateService(RUNNING, new FakeReleases(), buttonOf(new FakeUpdater(), { channels }));
  const served = { ...(await services(root, reporter)), updates };
  const put = { method: 'PUT', body: '{"channel":"edge"}' };
  const [status, body] = await running(served, root, (url) => get(`${url}/api/updates/channel`, put));
  assert.deepEqual(
    [status, body['error'], reporter.reports.map(([error]) => String(error))],
    [500, 'Something went wrong on the server', ['Error: the database did not answer']],
  );
});
