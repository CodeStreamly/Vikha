// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a server closes, an answer still being written ended after the grace; and what closes after it: in turn, once it
 * has closed, a failure reported and the rest still closed.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { afterEach, test, vi } from 'vitest';
import { closeWithin, servingUntilClosed } from '../../src/infrastructure/shutdown.ts';
import { KeptReports } from '../serving.ts';

test('the steps run in turn only once the server has closed, and a failing one does not stop the rest', async () => {
  const done: string[] = [];
  const reporter = new KeptReports();
  const full = new Error('the queues did not stop');
  const { server, stopped } = servingUntilClosed(
    createServer(),
    [
      () => Promise.reject(full),
      () => {
        done.push('database');
        return Promise.resolve();
      },
    ],
    reporter,
  );
  const before = [...done];
  server.close();
  await stopped;
  assert.deepEqual([before, done, reporter.reports], [[], ['database'], [[full, { source: 'shutdown' }]]]);
});

afterEach(() => {
  vi.useRealTimers();
});

test('an answer still being written when the server closes is ended after the grace, and the server closes', async () => {
  const server = createServer((_asked, answer) => answer.write('event: first\n\n'));
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const broken = Promise.withResolvers<string>();
  await new Promise<void>((resolve) => {
    get(`http://127.0.0.1:${String(port)}/`, (stream) => {
      stream.once('data', () => {
        resolve();
      });
      stream.once('error', (error) => {
        broken.resolve(error.message);
      });
    });
  });
  closeWithin(server, 20);
  await once(server, 'close');
  assert.equal(await broken.promise, 'aborted');
});

test('a server that closes before the grace is over leaves no timer waiting', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const server = createServer();
  await once(server.listen(0, '127.0.0.1'), 'listening');
  closeWithin(server, 5000);
  const waiting = vi.getTimerCount();
  await once(server, 'close');
  assert.deepEqual([waiting, vi.getTimerCount()], [1, 0]);
});
